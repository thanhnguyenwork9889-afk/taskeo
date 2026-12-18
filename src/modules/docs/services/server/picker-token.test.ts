import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
}));

vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import {
  PICKER_TOKEN_TIMEOUT_MS,
  getPickerAccessToken,
  type PickerTokenDeps,
} from "./picker-token";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { withGoogleDeadline } from "@/core/google/deadline";

const USER = "user-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const EXPIRY_MS = Date.UTC(2026, 10, 27, 10, 30, 0);

function namedError(name: string): Error {
  const error = new Error(`chi tiết nội bộ ${SECRET_TOKEN}`);
  error.name = name;
  return error;
}

function fakeGaxiosError(status: number) {
  const error = namedError("GaxiosError") as Error & Record<string, unknown>;
  error.status = status;
  error.config = { headers: { Authorization: `Bearer ${SECRET_TOKEN}` } };
  error.response = { data: { access_token: SECRET_TOKEN } };
  return error;
}

function fakeDeps(overrides: Partial<PickerTokenDeps> = {}) {
  const hasDriveScope = vi.fn<PickerTokenDeps["hasDriveScope"]>().mockResolvedValue(true);
  const getAccessToken = vi
    .fn<PickerTokenDeps["getAccessToken"]>()
    .mockResolvedValue({ token: SECRET_TOKEN, expiryDate: EXPIRY_MS });
  const deps: PickerTokenDeps = { hasDriveScope, getAccessToken, ...overrides };
  return { deps, hasDriveScope, getAccessToken };
}

function loggedText(spy: ReturnType<typeof vi.spyOn>): string {
  return JSON.stringify(spy.mock.calls);
}

/**
 * Lỗi gaxios thật khi Google từ chối refresh token (người dùng gỡ quyền / token hết hạn):
 * 400 + `response.data.error = "invalid_grant"` (T026).
 */
function fakeRevokedError() {
  const error = new Error(`invalid_grant ${SECRET_TOKEN}`);
  return Object.assign(error, {
    name: "GaxiosError",
    status: 400,
    [Symbol.for("gaxios-gaxios-error")]: true,
    config: { url: "https://oauth2.googleapis.com/token", data: `refresh_token=${SECRET_TOKEN}` },
    response: {
      status: 400,
      data: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    },
  });
}

describe("getPickerAccessToken", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mocks.hasGoogleScope.mockReset();
    mocks.getGoogleAuth.mockReset();
  });

  it("returns not_connected without fetching a token when drive.file is not granted", async () => {
    // Arrange
    const { deps, hasDriveScope, getAccessToken } = fakeDeps();
    hasDriveScope.mockResolvedValue(false);

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "not_connected" });
    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns the token with an ISO expiresAt from expiry_date", async () => {
    // Arrange
    const { deps, getAccessToken } = fakeDeps();

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({
      status: "ok",
      accessToken: SECRET_TOKEN,
      expiresAt: new Date(EXPIRY_MS).toISOString(),
    });
    expect(getAccessToken).toHaveBeenCalledWith(USER);
  });

  it.each([null, undefined])("returns expiresAt null when expiry_date is %s", async (expiryDate) => {
    // Arrange
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockResolvedValue({ token: SECRET_TOKEN, expiryDate }),
    });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "ok", accessToken: SECRET_TOKEN, expiresAt: null });
  });

  it("returns expiresAt null when expiry_date is not a valid timestamp", async () => {
    // Arrange
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockResolvedValue({ token: SECRET_TOKEN, expiryDate: Number.NaN }),
    });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "ok", accessToken: SECRET_TOKEN, expiresAt: null });
  });

  it.each(["", null, undefined])("returns error when the token is %j", async (token) => {
    // Arrange
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockResolvedValue({ token, expiryDate: EXPIRY_MS }),
    });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "error" });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "EmptyAccessTokenError" });
  });

  it("returns not_connected without logging on GoogleNotConnectedError", async () => {
    // Arrange
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockRejectedValue(namedError("GoogleNotConnectedError")),
    });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns not_connected without logging when the refresh token is revoked (400 invalid_grant)", async () => {
    // Arrange
    const { deps } = fakeDeps({ getAccessToken: vi.fn().mockRejectedValue(fakeRevokedError()) });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("logs one line without the token when the refresh fails with a Google error", async () => {
    // Arrange
    const { deps } = fakeDeps({ getAccessToken: vi.fn().mockRejectedValue(fakeGaxiosError(400)) });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "error" });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "GaxiosError", status: 400 });
    expect(loggedText(errorSpy)).not.toContain(SECRET_TOKEN);
  });

  it("logs only the error name for an unknown error carrying the token in its message", async () => {
    // Arrange
    const { deps } = fakeDeps({ getAccessToken: vi.fn().mockRejectedValue(namedError("Error")) });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "error" });
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "Error" });
    expect(loggedText(errorSpy)).not.toContain(SECRET_TOKEN);
  });

  it("returns error when the scope check itself fails", async () => {
    // Arrange
    const { deps, getAccessToken } = fakeDeps({
      hasDriveScope: vi.fn().mockRejectedValue(namedError("PrismaClientKnownRequestError")),
    });

    // Act
    const result = await getPickerAccessToken(USER, deps);

    // Assert
    expect(result).toEqual({ status: "error" });
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(loggedText(errorSpy)).not.toContain(SECRET_TOKEN);
  });

  it("returns error with a TimeoutError log when the token takes longer than the deadline", async () => {
    // Arrange
    vi.useFakeTimers();
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockReturnValue(new Promise(() => {})),
    });

    // Act
    const pending = getPickerAccessToken(USER, deps);
    await vi.advanceTimersByTimeAsync(PICKER_TOKEN_TIMEOUT_MS);
    const result = await pending;

    // Assert
    expect(PICKER_TOKEN_TIMEOUT_MS).toBe(10_000);
    expect(result).toEqual({ status: "error" });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, error: "TimeoutError" });
  });

  it("honours a custom deadline from deps", async () => {
    // Arrange
    vi.useFakeTimers();
    const { deps } = fakeDeps({
      getAccessToken: vi.fn().mockReturnValue(new Promise(() => {})),
      totalTimeoutMs: 50,
    });

    // Act
    const pending = getPickerAccessToken(USER, deps);
    await vi.advanceTimersByTimeAsync(50);

    // Assert
    expect(await pending).toEqual({ status: "error" });
  });

  describe("default deps", () => {
    it("checks drive.file and never loads the client when the scope is missing", async () => {
      // Arrange
      mocks.hasGoogleScope.mockResolvedValue(false);

      // Act
      const result = await getPickerAccessToken(USER);

      // Assert
      expect(result).toEqual({ status: "not_connected" });
      expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.drive);
      expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    });

    it("gets the token from getGoogleAuth(userId).getAccessToken() and reads expiry_date", async () => {
      // Arrange
      mocks.hasGoogleScope.mockResolvedValue(true);
      const getAccessToken = vi.fn().mockResolvedValue({ token: SECRET_TOKEN });
      mocks.getGoogleAuth.mockResolvedValue({
        getAccessToken,
        setCredentials: vi.fn(),
        credentials: { expiry_date: EXPIRY_MS },
      });

      // Act
      const result = await getPickerAccessToken(USER);

      // Assert
      expect(mocks.getGoogleAuth).toHaveBeenCalledWith(USER);
      expect(getAccessToken).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        status: "ok",
        accessToken: SECRET_TOKEN,
        expiresAt: new Date(EXPIRY_MS).toISOString(),
      });
    });

    it("drops the cached access_token and expiry_date before getAccessToken so Google must refresh", async () => {
      // Arrange
      mocks.hasGoogleScope.mockResolvedValue(true);
      const farFuture = Date.now() + 3_600_000;
      const auth = {
        credentials: { access_token: "ya29.CACHED", refresh_token: "1//R", expiry_date: farFuture } as Record<
          string,
          unknown
        >,
        setCredentials: vi.fn((next: Record<string, unknown>) => {
          auth.credentials = next;
        }),
        getAccessToken: vi.fn(async () => {
          expect(auth.credentials.access_token).toBeUndefined();
          expect(auth.credentials.expiry_date).toBeUndefined();
          expect(auth.credentials.refresh_token).toBe("1//R");
          return { token: SECRET_TOKEN };
        }),
      };
      mocks.getGoogleAuth.mockResolvedValue(auth);

      // Act
      const result = await getPickerAccessToken(USER);

      // Assert
      expect(auth.setCredentials).toHaveBeenCalledTimes(1);
      expect(auth.getAccessToken).toHaveBeenCalledTimes(1);
      expect(result.status).toBe("ok");
    });

    it("returns not_connected without logging when the forced refresh gets 400 invalid_grant", async () => {
      // Arrange
      mocks.hasGoogleScope.mockResolvedValue(true);
      mocks.getGoogleAuth.mockResolvedValue({
        credentials: { access_token: "ya29.CACHED", expiry_date: Date.now() + 3_600_000 },
        setCredentials: vi.fn(),
        getAccessToken: vi.fn().mockRejectedValue(fakeRevokedError()),
      });

      // Act
      const result = await getPickerAccessToken(USER);

      // Assert
      expect(result).toEqual({ status: "not_connected" });
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });
});

describe("request bị client bỏ (T066)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("getPickerAccessToken: abort → error, không log", async () => {
    const { deps, getAccessToken } = fakeDeps();
    getAccessToken.mockReturnValue(new Promise<never>(() => {}));
    const request = new AbortController();

    const pending = withGoogleDeadline(60_000, request.signal, () => getPickerAccessToken(USER, deps));
    await vi.waitFor(() => expect(getAccessToken).toHaveBeenCalled());
    request.abort();

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(console.error).not.toHaveBeenCalled();
  });
});
