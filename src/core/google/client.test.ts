import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

type TokensHandler = (tokens: Record<string, unknown>) => void;
type RejectedHandler = (error: unknown) => unknown;

const db = vi.hoisted(() => ({
  account: { findFirst: vi.fn(), updateMany: vi.fn() },
}));

const fake = vi.hoisted(() => {
  const state: { last: FakeOAuth2Instance | null } = { last: null };
  interface FakeInterceptor {
    resolved?: (value: unknown) => unknown;
    rejected?: (error: unknown) => unknown;
  }
  interface FakeOAuth2Instance {
    options: unknown[];
    setCredentials: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    handlers: Map<string, (tokens: Record<string, unknown>) => void>;
    transporter: { interceptors: { request: Set<FakeInterceptor>; response: Set<FakeInterceptor> } };
    endpoints: { oauth2TokenUrl: string };
    credentials: Record<string, unknown>;
  }
  class FakeOAuth2 implements FakeOAuth2Instance {
    handlers = new Map<string, (tokens: Record<string, unknown>) => void>();
    // Giống gaxios 8: mỗi client có Gaxios riêng, interceptors là Set.
    transporter = {
      interceptors: { request: new Set<FakeInterceptor>(), response: new Set<FakeInterceptor>() },
    };
    endpoints = { oauth2TokenUrl: "https://oauth2.googleapis.com/token" };
    credentials: Record<string, unknown> = {};
    setCredentials = vi.fn();
    on = vi.fn((event: string, handler: (tokens: Record<string, unknown>) => void) => {
      this.handlers.set(event, handler);
      return this;
    });
    options: unknown[];
    constructor(...options: unknown[]) {
      this.options = options;
      state.last = this;
    }
  }
  return { state, FakeOAuth2 };
});

const nextServer = vi.hoisted(() => ({ after: vi.fn() }));

vi.mock("next/server", () => ({ after: nextServer.after }));
vi.mock("@/core/db", () => ({ prisma: db }));
vi.mock("googleapis", () => ({ google: { auth: { OAuth2: fake.FakeOAuth2 } } }));

import { TokenDecryptError, decrypt, encrypt, type TokenColumn, type TokenContext } from "@/core/crypto";
import { encryptWithKey } from "@/core/token-cipher.mts";
import { GOOGLE_HTTP_TIMEOUT_MS, GoogleNotConnectedError, getGoogleAuth } from "./client";
import { buildDisconnectedAccountUpdate } from "./revoke";

const USER = "user-1";
const PROVIDER_ACCOUNT_ID = "google-sub-123";
/** Ngữ cảnh AAD của token Google đã lưu (T086). */
const ctx = (column: TokenColumn): TokenContext => ({ userId: USER, provider: "google", providerAccountId: PROVIDER_ACCOUNT_ID, column });
const ACCESS = "ya29.access-plain";
const REFRESH = "1//refresh-plain";
const EXPIRES_AT = 1_800_000_000;

function lastClient() {
  const client = fake.state.last;
  if (!client) throw new Error("OAuth2 chưa được khởi tạo");
  return client;
}

function tokensHandler(): TokensHandler {
  const handler = lastClient().handlers.get("tokens");
  if (!handler) throw new Error("Chưa đăng ký listener tokens");
  return handler;
}

function accountRow(overrides: Record<string, unknown> = {}, userId: string = USER) {
  const providerAccountId = typeof overrides.providerAccountId === "string" ? overrides.providerAccountId : PROVIDER_ACCOUNT_ID;
  // Token đã lưu gắn AAD của đúng tài khoản + cột (T086): tài khoản khác thì ciphertext khác ngữ cảnh.
  const context = (column: TokenColumn): TokenContext => ({ userId, provider: "google", providerAccountId, column });
  return {
    providerAccountId,
    access_token: encrypt(ACCESS, context("access_token")),
    refresh_token: encrypt(REFRESH, context("refresh_token")),
    expires_at: EXPIRES_AT,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  fake.state.last = null;
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getGoogleAuth", () => {
  it("tìm account google theo userId, thứ tự xác định giống granted-scopes", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());

    await getGoogleAuth(USER);

    expect(db.account.findFirst).toHaveBeenCalledTimes(1);
    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: USER, provider: "google" },
      orderBy: { createdAt: "asc" },
    });
  });

  it("ném GoogleNotConnectedError khi không có account", async () => {
    db.account.findFirst.mockResolvedValue(null);

    await expect(getGoogleAuth(USER)).rejects.toBeInstanceOf(GoogleNotConnectedError);
    expect(fake.state.last).toBeNull();
  });

  it("ném GoogleNotConnectedError khi refresh_token null", async () => {
    db.account.findFirst.mockResolvedValue(accountRow({ refresh_token: null }));

    await expect(getGoogleAuth(USER)).rejects.toBeInstanceOf(GoogleNotConnectedError);
    expect(fake.state.last).toBeNull();
  });

  it("refresh_token mã hoá bằng khoá khác (đổi TOKEN_ENCRYPTION_KEY) → ném TokenDecryptError, không ghi DB", async () => {
    // Arrange
    const row = accountRow();
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    db.account.findFirst.mockResolvedValue(row);

    // Act
    const error: unknown = await getGoogleAuth(USER).then(
      () => undefined,
      (reason: unknown) => reason,
    );

    // Assert
    expect(error).toBeInstanceOf(TokenDecryptError);
    expect((error as Error).name).toBe("TokenDecryptError");
    expect((error as Error).message).not.toContain(row.refresh_token);
    expect(db.account.updateMany).not.toHaveBeenCalled();
  });

  it("setCredentials nhận token đã giải mã và expiry_date = expires_at * 1000", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());

    const client = await getGoogleAuth(USER);

    expect(client).toBe(lastClient());
    expect(lastClient().setCredentials).toHaveBeenCalledWith({
      access_token: ACCESS,
      refresh_token: REFRESH,
      expiry_date: EXPIRES_AT * 1000,
    });
  });

  it("thiếu access_token và expires_at thì truyền undefined", async () => {
    db.account.findFirst.mockResolvedValue(accountRow({ access_token: null, expires_at: null }));

    await getGoogleAuth(USER);

    expect(lastClient().setCredentials).toHaveBeenCalledWith({
      access_token: undefined,
      refresh_token: REFRESH,
      expiry_date: undefined,
    });
  });

  it("khởi tạo OAuth2 dạng options với clientId, clientSecret và timeout HTTP", async () => {
    vi.stubEnv("AUTH_GOOGLE_ID", "client-id.apps.googleusercontent.com");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "client-secret-value");
    db.account.findFirst.mockResolvedValue(accountRow());

    await getGoogleAuth(USER);

    expect(lastClient().options).toEqual([
      {
        clientId: "client-id.apps.googleusercontent.com",
        clientSecret: "client-secret-value",
        transporterOptions: { timeout: GOOGLE_HTTP_TIMEOUT_MS },
      },
    ]);
  });

  it("không bật forceRefreshOnFailure (cờ đó refresh cả với 403; hành vi 401 test ở client.real-library.test.ts)", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());

    await getGoogleAuth(USER);

    expect(lastClient().options[0]).not.toHaveProperty("forceRefreshOnFailure");
  });

  it("đăng ký đúng một response interceptor có rejected, không có request interceptor", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());

    await getGoogleAuth(USER);

    const { request, response } = lastClient().transporter.interceptors;
    expect(request.size).toBe(0);
    expect(response.size).toBe(1);
    expect(typeof [...response][0]?.rejected).toBe("function");
  });

  it("mỗi client có interceptor riêng (không dùng chung giữa các user)", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());
    await getGoogleAuth(USER);
    const first = lastClient();
    db.account.findFirst.mockResolvedValue(accountRow({ providerAccountId: "google-sub-456" }, "user-2"));
    await getGoogleAuth("user-2");
    const second = lastClient();

    expect(second).not.toBe(first);
    expect(first.transporter.interceptors.response.size).toBe(1);
    expect(second.transporter.interceptors.response.size).toBe(1);
  });

  it("GOOGLE_HTTP_TIMEOUT_MS là số dương hữu hạn, không quá 30 s", () => {
    expect(Number.isFinite(GOOGLE_HTTP_TIMEOUT_MS)).toBe(true);
    expect(GOOGLE_HTTP_TIMEOUT_MS).toBeGreaterThan(0);
    expect(GOOGLE_HTTP_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });

  it("đăng ký listener tokens", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());

    await getGoogleAuth(USER);

    expect(lastClient().on).toHaveBeenCalledWith("tokens", expect.any(Function));
  });
});

describe("nâng token v1 lên v2 khi dùng (T086)", () => {
  function legacyRow() {
    const key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
    return {
      providerAccountId: PROVIDER_ACCOUNT_ID,
      access_token: encryptWithKey(ACCESS, key),
      refresh_token: encryptWithKey(REFRESH, key),
      expires_at: EXPIRES_AT,
    };
  }

  it("token v1 vẫn dùng được, và được ghi lại thành v2 có điều kiện theo đúng ciphertext đã đọc", async () => {
    const row = legacyRow();
    db.account.findFirst.mockResolvedValue(row);
    db.account.updateMany.mockResolvedValue({ count: 1 });

    await getGoogleAuth(USER);
    expect(lastClient().setCredentials).toHaveBeenCalledWith(expect.objectContaining({ access_token: ACCESS, refresh_token: REFRESH }));
    expect(nextServer.after).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));

    const { where, data } = db.account.updateMany.mock.calls[0]![0] as {
      where: Record<string, unknown>;
      data: Record<string, string>;
    };
    expect(where).toEqual({
      provider: "google",
      providerAccountId: PROVIDER_ACCOUNT_ID,
      refresh_token: row.refresh_token,
      access_token: row.access_token,
    });
    expect(data.refresh_token).toMatch(/^v2:/);
    expect(data.access_token).toMatch(/^v2:/);
    expect(decrypt(data.refresh_token!, ctx("refresh_token"))).toBe(REFRESH);
    expect(decrypt(data.access_token!, ctx("access_token"))).toBe(ACCESS);
  });

  it("chỉ nâng cột còn v1: access v2 giữ nguyên, refresh v1 được nâng", async () => {
    const legacy = legacyRow();
    db.account.findFirst.mockResolvedValue({ ...legacy, access_token: encrypt(ACCESS, ctx("access_token")) });
    db.account.updateMany.mockResolvedValue({ count: 1 });

    await getGoogleAuth(USER);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));

    const { data } = db.account.updateMany.mock.calls[0]![0] as { data: Record<string, string> };
    expect(Object.keys(data)).toEqual(["refresh_token"]);
  });

  it("token đã là v2 → không đăng ký việc nâng cấp, không ghi DB", async () => {
    db.account.findFirst.mockResolvedValue(accountRow());
    await getGoogleAuth(USER);
    expect(nextServer.after).not.toHaveBeenCalled();
    expect(db.account.updateMany).not.toHaveBeenCalled();
  });

  it("ghi nâng cấp lỗi → getGoogleAuth vẫn trả client, lỗi chỉ được log tên", async () => {
    db.account.findFirst.mockResolvedValue(legacyRow());
    db.account.updateMany.mockRejectedValue(new Error("DB hỏng, bí mật"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(getGoogleAuth(USER)).resolves.toBeDefined();
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalled());
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("bí mật");
  });
});

describe("sự kiện tokens", () => {
  let storedRefresh = "";

  beforeEach(() => {
    const row = accountRow();
    storedRefresh = row.refresh_token;
    db.account.findFirst.mockResolvedValue(row);
    db.account.updateMany.mockResolvedValue({ count: 1 });
  });

  function lastUpdateArgs() {
    const call = db.account.updateMany.mock.calls[0];
    if (!call) throw new Error("account.updateMany chưa được gọi");
    return call[0] as { where: unknown; data: Record<string, unknown> };
  }

  it("ghi access_token mã hoá và expires_at = floor(expiry_date / 1000), where có điều kiện refresh_token not null", async () => {
    await getGoogleAuth(USER);

    tokensHandler()({ access_token: "ya29.new-access", expiry_date: 1_900_000_000_999 });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));

    const { where, data } = lastUpdateArgs();
    // Ghim theo ciphertext refresh_token đã đọc (T086): ngắt kết nối / kết nối lại giữa chừng thì không ghi.
    expect(where).toEqual({
      provider: "google",
      providerAccountId: PROVIDER_ACCOUNT_ID,
      refresh_token: storedRefresh,
    });
    expect(typeof data.access_token).toBe("string");
    expect(data.access_token as string).toMatch(/^v2:/);
    expect(decrypt(data.access_token as string, ctx("access_token"))).toBe("ya29.new-access");
    expect(data.expires_at).toBe(1_900_000_000);
  });

  it("không có refresh_token / scope thì không có key tương ứng", async () => {
    await getGoogleAuth(USER);

    tokensHandler()({ access_token: "ya29.new-access", expiry_date: 1_900_000_000_000 });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));

    const { data } = lastUpdateArgs();
    expect(data).not.toHaveProperty("refresh_token");
    expect(data).not.toHaveProperty("scope");
    expect(Object.keys(data).sort()).toEqual(["access_token", "expires_at"]);
  });

  it("có refresh_token và scope thì ghi refresh_token mã hoá và scope", async () => {
    await getGoogleAuth(USER);

    tokensHandler()({
      access_token: "ya29.new-access",
      refresh_token: "1//new-refresh",
      expiry_date: 1_900_000_000_000,
      scope: "openid email profile",
    });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));

    const { data } = lastUpdateArgs();
    expect(data.refresh_token as string).toMatch(/^v2:/);
    expect(decrypt(data.refresh_token as string, ctx("refresh_token"))).toBe("1//new-refresh");
    expect(data.scope).toBe("openid email profile");
  });

  it("refresh_token xoay vòng: lần ghi sau ghim theo ciphertext mới ghi thành công, không theo bản đã đọc lúc đầu (T086)", async () => {
    await getGoogleAuth(USER);

    tokensHandler()({ refresh_token: "1//rotated", access_token: "ya29.one", expiry_date: 1_900_000_000_000 });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    const first = db.account.updateMany.mock.calls[0]![0] as { where: { refresh_token: string }; data: { refresh_token: string } };
    expect(first.where.refresh_token).toBe(storedRefresh);

    tokensHandler()({ access_token: "ya29.two", expiry_date: 1_900_000_100_000 });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(2));
    const second = db.account.updateMany.mock.calls[1]![0] as { where: { refresh_token: string } };
    expect(second.where.refresh_token).toBe(first.data.refresh_token);
  });

  it("0 dòng được cập nhật (đã ngắt Drive): không ném, không log", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    onTestFinished(() => {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      logSpy.mockRestore();
    });
    db.account.updateMany.mockResolvedValue({ count: 0 });
    await getGoogleAuth(USER);

    expect(() =>
      tokensHandler()({
        access_token: "ya29.late-access",
        refresh_token: "1//late-refresh",
        expiry_date: 1_900_000_000_000,
        scope: "openid email profile https://www.googleapis.com/auth/drive.file",
      }),
    ).not.toThrow();
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(lastUpdateArgs().where).toMatchObject({ refresh_token: storedRefresh });
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("after() nhận đúng một promise, chỉ xong khi việc ghi token đã xong", async () => {
    let release: (value: { count: number }) => void = () => undefined;
    db.account.updateMany.mockReturnValue(
      new Promise<{ count: number }>((resolve) => {
        release = resolve;
      }),
    );
    await getGoogleAuth(USER);

    tokensHandler()({ access_token: "ya29.new-access", expiry_date: 1_900_000_000_000 });

    expect(nextServer.after).toHaveBeenCalledTimes(1);
    const registered: unknown = nextServer.after.mock.calls[0]?.[0];
    expect(registered).toBeInstanceOf(Promise);
    let settled = false;
    void (registered as Promise<void>).then(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    release({ count: 1 });
    await expect(registered).resolves.toBeUndefined();
  });

  it("mỗi lần refresh đăng ký một việc ghi riêng với after()", async () => {
    await getGoogleAuth(USER);

    tokensHandler()({ access_token: "ya29.first" });
    tokensHandler()({ access_token: "ya29.second" });

    expect(nextServer.after).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(2));
  });

  it("after() ném (ngoài request scope): vẫn ghi token, không log", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => errorSpy.mockRestore());
    nextServer.after.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope.");
    });
    await getGoogleAuth(USER);

    expect(() => tokensHandler()({ access_token: "ya29.new-access" })).not.toThrow();

    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("lỗi DB: log userId + error.name, không có message, không chứa token gốc lẫn token đã mã hoá", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => errorSpy.mockRestore());
    const dbError = new Error("db down ya29.secret-new 1//secret-refresh");
    dbError.name = "PrismaClientKnownRequestError";
    db.account.updateMany.mockRejectedValue(dbError);
    await getGoogleAuth(USER);

    tokensHandler()({
      access_token: "ya29.secret-new",
      refresh_token: "1//secret-refresh",
      expiry_date: 1_900_000_000_000,
    });
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledTimes(1));

    const args = errorSpy.mock.calls[0];
    expect(args?.[1]).toEqual({ userId: USER, error: "PrismaClientKnownRequestError" });

    const updateData = lastUpdateArgs().data;
    const logged = JSON.stringify(args);
    expect(logged).not.toContain("db down");
    for (const secret of [
      "ya29.secret-new",
      "1//secret-refresh",
      updateData.access_token as string,
      updateData.refresh_token as string,
    ]) {
      expect(logged).not.toContain(secret);
    }
  });
});

/** Lỗi giống GaxiosError (symbol gaxios 8 + config + status), message chứa chuỗi giả làm bí mật. */
function gaxiosError(status: number, data: unknown, url?: string): Error {
  const error = new Error(`request failed ${REFRESH} ${ACCESS}`) as Error & Record<string | symbol, unknown>;
  error.name = "GaxiosError";
  error.status = status;
  error.config = {
    headers: { Authorization: `Bearer ${ACCESS}` },
    data: `refresh_token=${REFRESH}`,
    ...(url ? { url: new URL(url) } : {}),
  };
  error.response = { status, data };
  error[Symbol.for("gaxios-gaxios-error")] = "8.3.3";
  return error;
}

function invalidGrant(): Error {
  return gaxiosError(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
}

describe("token bị thu hồi (invalid_grant qua interceptor)", () => {
  /** Bản mã hoá refresh_token của dòng Account mà findFirst trả về (đặt lại mỗi test). */
  const STORED = { encryptedRefresh: "" };

  function rejected(): RejectedHandler {
    const interceptor = [...lastClient().transporter.interceptors.response][0];
    if (!interceptor?.rejected) throw new Error("Chưa đăng ký response interceptor");
    return interceptor.rejected;
  }

  /** Gọi rejected như gaxios (promiseChain.then(resolved, rejected)) và trả lỗi nó ném ra. */
  async function runRejected(error: unknown): Promise<unknown> {
    try {
      await rejected()(error);
    } catch (thrown) {
      return thrown;
    }
    throw new Error("rejected không ném lại lỗi");
  }

  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    const row = accountRow();
    STORED.encryptedRefresh = row.refresh_token;
    db.account.findFirst.mockResolvedValue(row);
    db.account.updateMany.mockResolvedValue({ count: 1 });
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
    logSpy.mockRestore();
    nextServer.after.mockReset();
  });

  function allLogs(): string {
    return JSON.stringify([warnSpy.mock.calls, errorSpy.mock.calls, logSpy.mock.calls]);
  }

  function expectNoSecretsInLogs() {
    const logged = allLogs();
    for (const secret of [REFRESH, ACCESS, STORED.encryptedRefresh, "request failed", "Token has been"]) {
      expect(logged).not.toContain(secret);
    }
  }

  it("xoá token: where có đúng bản mã hoá refresh_token đọc từ DB, data = buildDisconnectedAccountUpdate(); ném lại đúng lỗi gốc", async () => {
    await getGoogleAuth(USER);
    const original = invalidGrant();

    const thrown = await runRejected(original);

    expect(thrown).toBe(original);
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
    expect(db.account.updateMany).toHaveBeenCalledWith({
      where: { provider: "google", providerAccountId: PROVIDER_ACCOUNT_ID, refresh_token: STORED.encryptedRefresh },
      data: buildDisconnectedAccountUpdate(),
    });
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1));
    expect(warnSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "invalid_grant" });
    expect(errorSpy).not.toHaveBeenCalled();
    expectNoSecretsInLogs();
  });

  it("after() nhận đúng một promise cho việc xoá token; updateMany vẫn chạy; ném lại lỗi gốc", async () => {
    await getGoogleAuth(USER);
    const original = invalidGrant();

    const thrown = await runRejected(original);

    expect(thrown).toBe(original);
    expect(nextServer.after).toHaveBeenCalledTimes(1);
    const registered: unknown = nextServer.after.mock.calls[0]?.[0];
    expect(registered).toBeInstanceOf(Promise);
    await expect(registered).resolves.toBeUndefined();
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
  });

  it("invalid_grant lần hai trên cùng client: không gọi after() lại", async () => {
    await getGoogleAuth(USER);

    await runRejected(invalidGrant());
    await runRejected(invalidGrant());

    expect(nextServer.after).toHaveBeenCalledTimes(1);
  });

  it("after() ném (ngoài request scope): vẫn xoá token, vẫn ném lại lỗi gốc", async () => {
    nextServer.after.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope.");
    });
    await getGoogleAuth(USER);
    const original = invalidGrant();

    expect(await runRejected(original)).toBe(original);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
  });

  it("invalid_grant lần hai trên cùng client: không updateMany lần nữa, warn đúng một lần", async () => {
    await getGoogleAuth(USER);
    const first = invalidGrant();
    const second = invalidGrant();

    const [thrownA, thrownB] = await Promise.all([runRejected(first), runRejected(second)]);
    const thrownC = await runRejected(invalidGrant());

    expect(thrownA).toBe(first);
    expect(thrownB).toBe(second);
    expect(thrownC).toBeInstanceOf(Error);
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("updateMany khớp 0 dòng (đã xoá song song / vừa kết nối lại): không warn, không error", async () => {
    db.account.updateMany.mockResolvedValue({ count: 0 });
    await getGoogleAuth(USER);
    const original = invalidGrant();

    expect(await runRejected(original)).toBe(original);
    await vi.waitFor(() => expect(db.account.updateMany).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("không chờ việc xoá: DB treo thì lỗi gốc vẫn được ném lại ngay", async () => {
    let release: (value: { count: number }) => void = () => undefined;
    db.account.updateMany.mockReturnValue(
      new Promise<{ count: number }>((resolve) => {
        release = resolve;
      }),
    );
    await getGoogleAuth(USER);
    const original = invalidGrant();
    const TIMED_OUT = Symbol("timed-out");

    const result = await Promise.race([
      runRejected(original),
      new Promise((resolve) => setTimeout(() => resolve(TIMED_OUT), 200)),
    ]);

    expect(result).toBe(original);
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    release({ count: 1 });
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1));
  });

  it("DB lỗi khi xoá: vẫn ném lại lỗi gốc, console.error chỉ có tên lỗi, không token", async () => {
    const dbError = new Error(`db down ${STORED.encryptedRefresh} ${REFRESH}`);
    dbError.name = "PrismaClientKnownRequestError";
    db.account.updateMany.mockRejectedValue(dbError);
    await getGoogleAuth(USER);
    const original = invalidGrant();

    const thrown = await runRejected(original);

    expect(thrown).toBe(original);
    expect(db.account.updateMany).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledTimes(1));
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "PrismaClientKnownRequestError" });
    expect(allLogs()).not.toContain("db down");
    expectNoSecretsInLogs();
  });

  it("lỗi khác invalid_grant (401, 403, 400 khác, lỗi thường): không chạm DB, ném lại nguyên lỗi", async () => {
    await getGoogleAuth(USER);
    const errors = [
      gaxiosError(401, { error: { code: 401 } }, "https://www.googleapis.com/drive/v3/files"),
      gaxiosError(403, { error: { code: 403, errors: [{ reason: "insufficientPermissions" }] } }),
      gaxiosError(400, { error: "invalid_request" }),
      new TypeError("fetch failed"),
    ];

    for (const error of errors) {
      expect(await runRejected(error)).toBe(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(db.account.updateMany).not.toHaveBeenCalled();
    expect(db.account.findFirst).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("client khác (user khác) xoá riêng, theo đúng dòng Account của nó", async () => {
    await getGoogleAuth(USER);
    const handlerA = rejected();
    const rowB = accountRow({ providerAccountId: "google-sub-456" }, "user-2");
    db.account.findFirst.mockResolvedValue(rowB);
    await getGoogleAuth("user-2");
    const handlerB = rejected();

    await expect(Promise.resolve().then(() => handlerA(invalidGrant()))).rejects.toBeInstanceOf(Error);
    await expect(Promise.resolve().then(() => handlerB(invalidGrant()))).rejects.toBeInstanceOf(Error);

    expect(db.account.updateMany).toHaveBeenCalledTimes(2);
    expect(db.account.updateMany).toHaveBeenNthCalledWith(2, {
      where: { provider: "google", providerAccountId: "google-sub-456", refresh_token: rowB.refresh_token },
      data: buildDisconnectedAccountUpdate(),
    });
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(2));
  });
});

describe("401 từ API: bỏ expiry_date để thư viện refresh đúng một lần", () => {
  const CREDS = { access_token: ACCESS, refresh_token: REFRESH, expiry_date: EXPIRES_AT * 1000 };

  async function setup() {
    db.account.findFirst.mockResolvedValue(accountRow());
    await getGoogleAuth(USER);
    const client = lastClient();
    client.credentials = { ...CREDS };
    client.setCredentials.mockClear();
    const interceptor = [...client.transporter.interceptors.response][0];
    if (!interceptor?.rejected) throw new Error("Chưa đăng ký response interceptor");
    const handler = interceptor.rejected;
    return {
      client,
      run: async (error: unknown) => {
        await expect(Promise.resolve().then(() => handler(error))).rejects.toBe(error);
      },
    };
  }

  it("401 từ API: setCredentials giữ token, expiry_date = undefined; không chạm DB", async () => {
    const { client, run } = await setup();

    await run(gaxiosError(401, { error: { code: 401 } }, "https://www.googleapis.com/drive/v3/files?fields=id"));

    expect(client.setCredentials).toHaveBeenCalledTimes(1);
    expect(client.setCredentials).toHaveBeenCalledWith({ ...CREDS, expiry_date: undefined });
    expect(db.account.updateMany).not.toHaveBeenCalled();
  });

  it("403 từ API, 401 từ token endpoint, 401 không có config.url: không đổi credentials", async () => {
    const { client, run } = await setup();

    await run(gaxiosError(403, { error: { code: 403 } }, "https://www.googleapis.com/drive/v3/files"));
    await run(gaxiosError(401, { error: "invalid_client" }, "https://oauth2.googleapis.com/token"));
    await run(gaxiosError(401, { error: { code: 401 } }));

    expect(client.setCredentials).not.toHaveBeenCalled();
  });
});
