import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { reportBoundaryError } from "./report-client-error";

const scope = vi.hoisted(() => ({ setTag: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({
  withScope: vi.fn((run: (current: typeof scope) => void) => run(scope)),
  captureException: vi.fn(),
}));

const DSN = "https://abc@o1.ingest.sentry.io/2";
const capture = vi.mocked(Sentry.captureException);

beforeEach(() => {
  vi.clearAllMocks();
  capture.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("reportBoundaryError", () => {
  it.each(["", "   "])("does nothing when the DSN is %j", (dsn) => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);

    reportBoundaryError(new Error("x"), "app-error");

    expect(Sentry.withScope).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it.each(["app-error", "global-error"] as const)("captures once with tags from %s", (boundary) => {
    const error = Object.assign(new Error("x"), { digest: "1234567890" });

    reportBoundaryError(error, boundary);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(error);
    expect(scope.setTag.mock.calls).toEqual([
      ["boundary", boundary],
      ["runtime", "browser"],
      ["digest", "1234567890"],
    ]);
  });

  /** Tag sai mẫu bị bộ lọc bỏ âm thầm. */
  it.each(["app-error", "global-error"] as const)("sets tags that survive the event filter for %s", (boundary) => {
    reportBoundaryError(Object.assign(new Error("x"), { digest: "1234567890" }), boundary);

    const tags = Object.fromEntries(scope.setTag.mock.calls);

    expect(filterSentryEvent({ tags }).tags).toEqual(tags);
  });

  it.each([new Error("x"), Object.assign(new Error("x"), { digest: 42 }), "boom", null, undefined])(
    "captures %j without a digest tag",
    (error) => {
      reportBoundaryError(error, "app-error");

      expect(capture).toHaveBeenCalledWith(error);
      expect(scope.setTag.mock.calls.map(([key]) => key)).toEqual(["boundary", "runtime"]);
    },
  );

  it("does not throw when the SDK throws, and logs no detail", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    capture.mockImplementation(() => {
      throw new Error("secret detail");
    });

    expect(() => reportBoundaryError(new Error("x"), "app-error")).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).not.toContain("secret detail");
  });
});
