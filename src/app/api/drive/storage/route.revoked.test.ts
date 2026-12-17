import { beforeEach, describe, expect, it, vi } from "vitest";

// Test route qua hàm server THẬT (`getDriveStorageQuota` + `drive-errors`): chỉ mock các cạnh
// (phiên, scope đã cấp, `./client`, `googleapis`). Khác `route.test.ts` (mock cả hàm server),
// test này chứng minh Google `400 invalid_grant` đi hết đường route → 403, không phải 502.

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
  aboutGet: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));

import { GET } from "./route";

const SECRET_TOKEN = "1//SECRET-REFRESH-TOKEN";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Hình dạng GaxiosError thật khi google-auth-library refresh bằng token đã bị thu hồi. */
function gaxiosError(status: number, data: unknown): Error {
  const error = new Error(status === 400 ? "invalid_grant" : `Request failed with status code ${status}`);
  error.name = "GaxiosError";
  return Object.assign(error, {
    status,
    code: String(status),
    config: { url: TOKEN_URL, method: "POST", body: `refresh_token=${SECRET_TOKEN}` },
    response: { status, statusText: status === 400 ? "Bad Request" : "Internal Server Error", headers: {}, data },
  });
}

const REVOKED = () =>
  gaxiosError(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.hasGoogleScope.mockResolvedValue(true);
  mocks.getGoogleAuth.mockResolvedValue({ fake: "auth" });
  mocks.googleDrive.mockReturnValue({ about: { get: mocks.aboutGet } });
});

describe("GET /api/drive/storage — token Google bị thu hồi (hàm server thật)", () => {
  it("Google 400 invalid_grant → 403 drive_not_connected, không 502, không console.error", async () => {
    mocks.aboutGet.mockRejectedValue(REVOKED());
    const response = await GET(new Request("https://taskeo.test/api/drive/storage"));

    expect(mocks.aboutGet).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBe("drive_not_connected");
    expect(JSON.stringify(json)).not.toContain(SECRET_TOKEN);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("đối chứng: Google 500 → 502 và có log lỗi", async () => {
    mocks.aboutGet.mockRejectedValue(gaxiosError(500, { error: { code: 500, message: "backendError" } }));
    const response = await GET(new Request("https://taskeo.test/api/drive/storage"));

    expect(response.status).toBe(502);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
