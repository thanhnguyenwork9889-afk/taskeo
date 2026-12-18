import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Test route qua hàm server THẬT (`getPickerAccessToken` + `drive-errors`): chỉ mock các cạnh
// (phiên, scope đã cấp, `./client`). Auth giả mô phỏng google-auth-library: còn access_token trong
// bộ nhớ thì trả luôn (token đã chết), chỉ khi bị buộc refresh mới gặp 400 invalid_grant.

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import { GET } from "./route";

const REFRESH_TOKEN = "1//SECRET-REFRESH-TOKEN";
const DEAD_TOKEN = "ya29.DEAD";
const LIVE_TOKEN = "ya29.LIVE";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function revokedError(): Error {
  const error = new Error("invalid_grant");
  error.name = "GaxiosError";
  return Object.assign(error, {
    status: 400,
    code: "400",
    config: { url: TOKEN_URL, method: "POST", body: `refresh_token=${REFRESH_TOKEN}` },
    response: {
      status: 400,
      statusText: "Bad Request",
      headers: {},
      data: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    },
  });
}

/** `refreshOutcome`: token mới nếu refresh được, hoặc lỗi nếu Google từ chối. */
interface FakeCredentials {
  access_token?: string;
  refresh_token: string;
  expiry_date?: number;
}

function fakeAuth(refreshOutcome: { token: string } | Error) {
  const auth = {
    credentials: {
      access_token: DEAD_TOKEN,
      refresh_token: REFRESH_TOKEN,
      expiry_date: Date.now() + 3_600_000,
    } as FakeCredentials,
    setCredentials(next: FakeCredentials) {
      auth.credentials = next;
    },
    async getAccessToken() {
      if (auth.credentials.access_token) return { token: auth.credentials.access_token };
      if (refreshOutcome instanceof Error) throw refreshOutcome;
      return { token: refreshOutcome.token };
    },
  };
  return auth;
}

function consoleText(): string {
  return JSON.stringify(
    (["log", "info", "warn", "error", "debug"] as const).flatMap((m) => vi.mocked(console[m]).mock.calls),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GOOGLE_PICKER_API_KEY", "dev-key");
  vi.stubEnv("GOOGLE_CLOUD_PROJECT_NUMBER", "123456");
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation(() => undefined);
  }
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.hasGoogleScope.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/drive/picker-token — token Google bị thu hồi (hàm server thật)", () => {
  it("refresh bị từ chối 400 invalid_grant → 403 drive_not_connected, không lộ token, không log", async () => {
    mocks.getGoogleAuth.mockResolvedValue(fakeAuth(revokedError()));
    const response = await GET(new Request("https://taskeo.test/api/drive/picker-token"));

    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = JSON.stringify(await response.json());
    expect(text).toContain("drive_not_connected");
    expect(text).not.toContain("DEAD");
    expect(text).not.toContain(REFRESH_TOKEN);
    expect(consoleText()).not.toContain("DEAD");
    expect(consoleText()).not.toContain(REFRESH_TOKEN);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("đối chứng: token sống (refresh được) → 200 với token mới và Cache-Control no-store", async () => {
    mocks.getGoogleAuth.mockResolvedValue(fakeAuth({ token: LIVE_TOKEN }));
    const response = await GET(new Request("https://taskeo.test/api/drive/picker-token"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const json = await response.json();
    expect(json.error).toBeNull();
    expect(json.data.accessToken).toBe(LIVE_TOKEN);
  });
});
