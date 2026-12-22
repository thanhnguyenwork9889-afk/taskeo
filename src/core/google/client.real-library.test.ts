import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Chạy `getGoogleAuth` với google-auth-library 11 / gaxios 8 **thật** (không mock googleapis) để
 * chứng minh thứ tự interceptor ↔ refresh của thư viện. Hoàn toàn offline: mỗi client nhận
 * `transporter.defaults.fetchImplementation` giả trước request đầu tiên (gaxios đọc
 * `config.fetchImplementation || this.defaults.fetchImplementation` trước khi tự nạp node-fetch);
 * URL lạ thì fetch giả ném, không bao giờ có request mạng thật.
 */

const db = vi.hoisted(() => ({
  account: { findFirst: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("@/core/db", () => ({ prisma: db }));

import { encrypt, type TokenColumn, type TokenContext } from "@/core/crypto";
import { getGoogleAuth } from "./client";
import { isInvalidGrantError } from "./drive-errors";
import { buildDisconnectedAccountUpdate } from "./revoke";

const USER = "user-1";
const PROVIDER_ACCOUNT_ID = "google-sub-123";
const ctx = (column: TokenColumn): TokenContext => ({ userId: "user-1", provider: "google", providerAccountId: PROVIDER_ACCOUNT_ID, column });
const API_URL = "https://www.googleapis.com/drive/v3/files";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

type FetchStub = ReturnType<typeof vi.fn<(url: unknown, init?: unknown) => Promise<Response>>>;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const API_401 = () => json(401, { error: { code: 401, message: "Invalid Credentials", status: "UNAUTHENTICATED" } });

/** Trả lần lượt các response theo URL; URL khác API_URL / TOKEN_URL thì ném. */
function fetchStub(responses: { api: (() => Response)[]; token: (() => Response)[] }): FetchStub {
  return vi.fn(async (url: unknown) => {
    const href = String(url).split("?")[0];
    const queue = href === API_URL ? responses.api : href === TOKEN_URL ? responses.token : undefined;
    if (!queue) throw new Error(`fetch giả: URL không mong đợi ${href}`);
    const next = queue.shift();
    if (!next) throw new Error(`fetch giả: hết response cho ${href}`);
    return next();
  });
}

function calls(fetch: FetchStub, target: string): number {
  return fetch.mock.calls.filter(([url]) => String(url).split("?")[0] === target).length;
}

let encryptedRefresh = "";

async function clientWith(fetch: FetchStub) {
  const client = await getGoogleAuth(USER);
  client.transporter.defaults.fetchImplementation = fetch as unknown as typeof globalThis.fetch;
  // Lưới an toàn: không bao giờ gửi request khi fetch giả chưa được gắn.
  expect(client.transporter.defaults.fetchImplementation).toBe(fetch);
  return client;
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("AUTH_GOOGLE_ID", "test-client-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "test-client-secret");
  encryptedRefresh = encrypt("1//refresh-plain", ctx("refresh_token"));
  db.account.findFirst.mockResolvedValue({
    providerAccountId: PROVIDER_ACCOUNT_ID,
    access_token: encrypt("ya29.dead-access", ctx("access_token")),
    refresh_token: encryptedRefresh,
    // Còn hạn 1 giờ trong DB: thư viện không tự refresh trước request.
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  });
  db.account.updateMany.mockResolvedValue({ count: 1 });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("getGoogleAuth với google-auth-library thật (fetch giả, offline)", () => {
  it("401 từ API rồi token endpoint trả invalid_grant: xoá token đúng dòng, lỗi ném ra phân loại revoked", async () => {
    const fetch = fetchStub({
      api: [API_401],
      token: [() => json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." })],
    });
    const client = await clientWith(fetch);

    const thrown = await client.request({ url: API_URL }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(isInvalidGrantError(thrown)).toBe(true);
    expect(calls(fetch, API_URL)).toBe(1);
    expect(calls(fetch, TOKEN_URL)).toBe(1);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    expect(db.account.updateMany).toHaveBeenCalledWith({
      where: { provider: "google", providerAccountId: PROVIDER_ACCOUNT_ID, refresh_token: encryptedRefresh },
      data: buildDisconnectedAccountUpdate(),
    });
  });

  it("401 từ API rồi refresh thành công: gọi lại API đúng một lần và thành công, một lần gọi token endpoint", async () => {
    const fetch = fetchStub({
      api: [API_401, () => json(200, { files: [] })],
      token: [() => json(200, { access_token: "ya29.fresh-access", expires_in: 3599, token_type: "Bearer" })],
    });
    const client = await clientWith(fetch);

    const res = await client.request<{ files: unknown[] }>({ url: API_URL });

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ files: [] });
    expect(calls(fetch, API_URL)).toBe(2);
    expect(calls(fetch, TOKEN_URL)).toBe(1);
    expect(client.credentials.access_token).toBe("ya29.fresh-access");
    expect(client.credentials.expiry_date).toEqual(expect.any(Number));
    // Lần gọi lại mang access token mới.
    const retryInit = fetch.mock.calls[2]?.[1] as { headers: Headers };
    expect(new Headers(retryInit.headers).get("authorization")).toBe("Bearer ya29.fresh-access");
  });

  it("403 từ API: không gọi token endpoint, ném 403, không chạm DB", async () => {
    const fetch = fetchStub({
      api: [() => json(403, { error: { code: 403, errors: [{ reason: "insufficientFilePermissions" }] } })],
      token: [],
    });
    const client = await clientWith(fetch);

    const thrown = await client.request({ url: API_URL }).then(
      () => undefined,
      (error: unknown) => error,
    );
    await settle();

    expect((thrown as { status?: number }).status).toBe(403);
    expect(calls(fetch, API_URL)).toBe(1);
    expect(calls(fetch, TOKEN_URL)).toBe(0);
    expect(db.account.updateMany).not.toHaveBeenCalled();
  });

  it("401 cả sau khi refresh thành công: chỉ refresh một lần, không lặp vô hạn, ném 401", async () => {
    const fetch = fetchStub({
      api: [API_401, API_401],
      token: [() => json(200, { access_token: "ya29.fresh-access", expires_in: 3599, token_type: "Bearer" })],
    });
    const client = await clientWith(fetch);

    const thrown = await client.request({ url: API_URL }).then(
      () => undefined,
      (error: unknown) => error,
    );
    await settle();

    expect((thrown as { status?: number }).status).toBe(401);
    expect(calls(fetch, API_URL)).toBe(2);
    expect(calls(fetch, TOKEN_URL)).toBe(1);
    // Chỉ persistTokens sau refresh thành công; không có xoá token.
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
    expect(db.account.updateMany.mock.calls[0]?.[0]).toMatchObject({ where: { refresh_token: encryptedRefresh } });
  });
});
