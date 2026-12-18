import { beforeEach, describe, expect, it, vi } from "vitest";

// Limiter nằm ở mức module: mỗi test nạp lại route (vi.resetModules) để có limiter mới.

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  getPickerAccessToken: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/modules/docs/server", () => ({ getPickerAccessToken: mocks.getPickerAccessToken }));

const LIMIT = 10;

async function loadGet(): Promise<() => Promise<Response>> {
  vi.resetModules();
  const { GET } = await import("./route");
  return () => GET(new Request("https://taskeo.test/api/drive/picker-token"));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GOOGLE_PICKER_API_KEY", "dev-key");
  vi.stubEnv("GOOGLE_CLOUD_PROJECT_NUMBER", "123456");
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.getPickerAccessToken.mockResolvedValue({ status: "ok", accessToken: "ya29.X", expiresAt: 123 });
});

describe("GET /api/drive/picker-token — giới hạn tần suất", () => {
  it("dưới hạn → 200", async () => {
    const GET = await loadGet();
    for (let i = 0; i < LIMIT; i++) {
      expect((await GET()).status).toBe(200);
    }
  });

  it("vượt hạn → 429, rate_limited, Retry-After, no-store, không gọi getPickerAccessToken", async () => {
    const GET = await loadGet();
    for (let i = 0; i < LIMIT; i++) await GET();
    mocks.getPickerAccessToken.mockClear();

    const response = await GET();

    expect(response.status).toBe(429);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const retryAfter = Number(response.headers.get("Retry-After"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBe("rate_limited");
    expect(mocks.getPickerAccessToken).not.toHaveBeenCalled();
  });

  it("401 không bị đếm", async () => {
    const GET = await loadGet();
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    for (let i = 0; i < LIMIT + 5; i++) expect((await GET()).status).toBe(401);

    mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
    expect((await GET()).status).toBe(200);
  });

  it("người dùng khác không bị ảnh hưởng", async () => {
    const GET = await loadGet();
    for (let i = 0; i < LIMIT; i++) await GET();
    expect((await GET()).status).toBe(429);

    mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_2" });
    expect((await GET()).status).toBe(200);
  });
});
