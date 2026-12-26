import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { initClientMonitoring } from "../../setup/init";
import { initServerMonitoring } from "../../setup/init-server";

vi.mock("@sentry/nextjs", () => ({
  init: vi.fn(),
  onUnhandledRejectionIntegration: vi.fn((options: unknown) => ({ name: "OnUnhandledRejection", options })),
}));

const DSN = "https://abc@o1.ingest.sentry.io/2";
const sentryInit = vi.mocked(Sentry.init);

describe.each([
  ["initServerMonitoring", initServerMonitoring],
  ["initClientMonitoring", initClientMonitoring],
])("%s", (_name, initMonitoring) => {
  beforeEach(() => {
    sentryInit.mockReset();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", "0123456789abcdef");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("does not initialise the SDK without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

    initMonitoring();

    expect(sentryInit).not.toHaveBeenCalled();
  });

  it("initialises with the app environment and release", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);

    initMonitoring();

    expect(sentryInit).toHaveBeenCalledTimes(1);
    expect(sentryInit.mock.calls[0][0]).toMatchObject({
      dsn: DSN,
      environment: "development",
      release: "0123456789abcdef",
      sendClientReports: false,
    });
  });

  it("does not throw when the SDK throws, and logs no detail", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sentryInit.mockImplementation(() => {
      throw new Error("secret detail");
    });

    expect(() => initMonitoring()).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).not.toContain("secret detail");
  });

  it("does not throw on an invalid app environment", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "staging");
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => initMonitoring()).not.toThrow();
    expect(sentryInit).not.toHaveBeenCalled();
  });
});

describe("unhandled rejections", () => {
  beforeEach(() => {
    sentryInit.mockReset();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("captures them on the server without printing the error", () => {
    initServerMonitoring();

    const options = sentryInit.mock.calls[0][0] as { integrations: (list: { name: string }[]) => unknown[] };

    expect(options.integrations([{ name: "OnUnhandledRejection" }, { name: "Console" }])).toEqual([
      { name: "OnUnhandledRejection", options: { mode: "none" } },
    ]);
  });
});
