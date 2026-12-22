import { beforeEach, describe, expect, it, vi } from "vitest";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/gmail";

// Route qua hàm server THẬT (`getUnreadMailCount` + `drive-errors`): chỉ mock các cạnh (phiên, scope đã cấp,
// `./client`, `googleapis`). Giống `calendar/today/route.revoked.test.ts`: chứng minh `invalid_grant` đi hết đường → 403.

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleGmail: vi.fn(),
  labelsGet: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));
vi.mock("googleapis", () => ({ google: { gmail: mocks.googleGmail } }));

import { GET } from "./route";

const SECRET_TOKEN = "1//SECRET-REFRESH-TOKEN";

function request(): Request {
  return new Request("http://localhost/api/gmail/unread");
}

function gaxiosError(status: number, data: unknown): Error {
  const error = new Error(status === 400 ? "invalid_grant" : `Request failed with status code ${status}`);
  error.name = "GaxiosError";
  return Object.assign(error, {
    status,
    code: String(status),
    config: { url: "https://oauth2.googleapis.com/token", method: "POST", body: `refresh_token=${SECRET_TOKEN}` },
    response: { status, statusText: "x", headers: {}, data },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.hasGoogleScope.mockResolvedValue(true);
  mocks.getGoogleAuth.mockResolvedValue({ fake: "auth" });
  mocks.googleGmail.mockReturnValue({ users: { labels: { get: mocks.labelsGet } } });
  mocks.labelsGet.mockResolvedValue({ data: { id: "INBOX", messagesUnread: 12 } });
});

describe("GET /api/gmail/unread", () => {
  it("200 { data: { unread } }, gọi labels.get INBOX", async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { unread: 12 }, error: null });
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.labelsGet.mock.calls[0]?.[0]).toEqual({ userId: "me", id: "INBOX" });
  });

  it("chưa đăng nhập → 401, không đọc scope", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });

    expect((await GET(request())).status).toBe(401);
    expect(mocks.hasGoogleScope).not.toHaveBeenCalled();
  });

  it("demo / cấu hình thiếu → 503", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });

    expect((await GET(request())).status).toBe(503);
  });

  it("chưa cấp scope gmail.labels → 403 gmail_not_connected, không nạp googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe(GMAIL_NOT_CONNECTED_CODE);
    expect(mocks.googleGmail).not.toHaveBeenCalled();
  });

  it("Google 400 invalid_grant (token bị thu hồi) → 403 gmail_not_connected, không phải 502, không lộ token", async () => {
    mocks.labelsGet.mockRejectedValue(gaxiosError(400, { error: "invalid_grant" }));

    const response = await GET(request());

    expect(response.status).toBe(403);
    const text = await response.text();
    expect(text).toContain(GMAIL_NOT_CONNECTED_CODE);
    expect(text).not.toContain(SECRET_TOKEN);
  });

  it("Google 500 → 502 thông báo chung, log không chứa token", async () => {
    mocks.labelsGet.mockRejectedValue(gaxiosError(500, { error: "backendError" }));

    const response = await GET(request());

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(SECRET_TOKEN);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(SECRET_TOKEN);
  });

  it("phản hồi thiếu messagesUnread → 502", async () => {
    mocks.labelsGet.mockResolvedValue({ data: { id: "INBOX" } });

    expect((await GET(request())).status).toBe(502);
  });

  it("lỗi bất ngờ (đọc phiên ném) → 500 thông báo chung", async () => {
    mocks.getApiUserId.mockRejectedValue(new Error("PrismaClientKnownRequestError: bảng bí mật"));

    const response = await GET(request());

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("bí mật");
  });
});
