import { afterEach, describe, expect, it, vi } from "vitest";
import { dropBreadcrumb, filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { buildSentryOptions } from "./sentry-options";

const DSN = "https://abc@o1.ingest.sentry.io/2";
const RELEASE = "0123456789abcdef";

function build() {
  const options = buildSentryOptions({ dsn: DSN, environment: "production", release: RELEASE });
  if (options === null) throw new Error("expected options");
  return options;
}

describe("buildSentryOptions", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // SDK đọc `options.debug ?? SENTRY_DEBUG`: phải đặt `false` rõ ràng, log debug có message lỗi.
  it("keeps SDK debug logging off even when SENTRY_DEBUG is set", () => {
    vi.stubEnv("SENTRY_DEBUG", "1");

    expect(build().debug).toBe(false);
  });

  it("returns null without a DSN", () => {
    expect(buildSentryOptions({ dsn: null, environment: "development", release: undefined })).toBeNull();
  });

  it("passes dsn, environment and release through", () => {
    expect(build()).toMatchObject({ dsn: DSN, environment: "production", release: RELEASE });
  });

  it("has no tracing keys", () => {
    const keys = Object.keys(build());

    expect(keys).not.toContain("tracesSampleRate");
    expect(keys).not.toContain("tracesSampler");
    expect(keys).not.toContain("tracePropagationTargets");
  });

  it("turns off every data collection category", () => {
    expect(build().dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    });
  });

  it("filters errors and drops everything else", () => {
    const options = build();

    expect(options.beforeSend).toBe(filterSentryEvent);
    expect(options.beforeSendTransaction()).toBeNull();
    expect(options.beforeSendLog()).toBeNull();
    expect(options.beforeSendMetric()).toBeNull();
    expect(options.beforeBreadcrumb).toBe(dropBreadcrumb);
    expect(options).toMatchObject({
      maxBreadcrumbs: 0,
      sendClientReports: false,
      enableOpenTelemetrySetup: false,
      // beforeSendTransaction chỉ chạy ở chế độ "static".
      traceLifecycle: "static",
    });
  });

  it("keeps only allow-listed integrations", () => {
    const allowed = [
      "EventFilters",
      "FunctionToString",
      "BrowserApiErrors",
      "GlobalHandlers",
      "LinkedErrors",
      "Dedupe",
      "OnUncaughtException",
      "OnUnhandledRejection",
    ];
    const rejected = [
      "Breadcrumbs",
      "BrowserSession",
      "ProcessSession",
      "BrowserTracing",
      "Console",
      "Http",
      "NodeFetch",
      "WinterCGFetch",
      "HttpContext",
      "RequestData",
      "ContextLines",
      "LocalVariables",
      "Modules",
      "SomethingAddedLater",
    ];

    const result = build().integrations([...rejected, ...allowed].map((name) => ({ name })));

    expect(result.map((integration) => integration.name)).toEqual(allowed);
  });
});
