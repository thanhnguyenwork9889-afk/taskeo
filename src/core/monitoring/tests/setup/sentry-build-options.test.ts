import { afterEach, describe, expect, it, vi } from "vitest";
import { sentryBuildOptions } from "../../setup/sentry-build-options";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sentryBuildOptions", () => {
  it.each([undefined, "", "   "])("không có token (%j) → tắt source map, im lặng", (token) => {
    const options = sentryBuildOptions({ SENTRY_AUTH_TOKEN: token });

    expect(options.authToken).toBeUndefined();
    expect(options.sourcemaps).toEqual({ upload: false, injectDebugIds: false, delete: true });
    expect(options.silent).toBe(true);
  });

  it("có token → upload source map và xoá khỏi bản deploy", () => {
    const options = sentryBuildOptions({ SENTRY_AUTH_TOKEN: " tok " });

    expect(options.authToken).toBe("tok");
    expect(options.sourcemaps).toEqual({ delete: true });
    expect(options.silent).toBe(false);
  });

  it("org / project mặc định, ghi đè được bằng biến môi trường", () => {
    expect(sentryBuildOptions({})).toMatchObject({ org: "no-company-e4", project: "taskeo" });
    expect(sentryBuildOptions({ SENTRY_ORG: "o", SENTRY_PROJECT: "p" })).toMatchObject({ org: "o", project: "p" });
  });

  it("upload lỗi chỉ cảnh báo tên lỗi, không in message", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => sentryBuildOptions({}).errorHandler(new TypeError("secret-token-123"))).not.toThrow();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).toContain("TypeError");
    expect(String(warn.mock.calls[0])).not.toContain("secret-token-123");
  });

  it("cắt tracing / log gỡ lỗi, không đo mã server, không nhúng danh sách route", () => {
    expect(sentryBuildOptions({})).toMatchObject({
      telemetry: false,
      bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
      buildTimeInstrumentation: false,
      routeManifestInjection: false,
    });
  });
});
