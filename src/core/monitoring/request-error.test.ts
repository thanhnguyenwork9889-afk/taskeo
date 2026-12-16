import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { markReported } from "./reported-mark";
import { captureServerRequestError } from "./request-error";

const scope = vi.hoisted(() => ({ setTag: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({
  withScope: vi.fn((callback: (value: typeof scope) => void) => callback(scope)),
  captureRequestError: vi.fn(),
}));

const capture = vi.mocked(Sentry.captureRequestError);

const request = {
  path: "/api/tasks/abc?token=secret#frag",
  method: "PATCH",
  headers: { cookie: "session=secret", authorization: "Bearer secret" },
};
const context = {
  routerKind: "App Router",
  routePath: "/api/tasks/[id]/route",
  routeType: "route",
  revalidateReason: undefined,
} as const;

const tags = () => Object.fromEntries(scope.setTag.mock.calls);

describe("captureServerRequestError", () => {
  beforeEach(() => {
    vi.mocked(Sentry.withScope).mockClear();
    capture.mockReset();
    scope.setTag.mockReset();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://abc@o1.ingest.sentry.io/2");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("captures once without headers, cookies or query", () => {
    const error = new Error("boom");

    captureServerRequestError(error, request, context);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(error, { path: "/api/tasks/abc", method: "PATCH", headers: {} }, context);
    expect(JSON.stringify(capture.mock.calls)).not.toContain("secret");
  });

  it("skips an error that was already reported (Auth.js logger)", () => {
    const error = new Error("boom");
    markReported(error);

    captureServerRequestError(error, request, context);

    expect(capture).not.toHaveBeenCalled();
  });

  it("sets tags that the event filter keeps", () => {
    const error = Object.assign(new Error("boom"), { digest: "1234567890" });

    captureServerRequestError(error, request, context);

    const expected = { runtime: "nodejs", routeType: "route", routePath: "/api/tasks/[id]/route", digest: "1234567890" };
    expect(tags()).toEqual(expected);
    expect(filterSentryEvent({ tags: tags() }).tags).toEqual(expected);
  });

  it.each(["/(app)/projects/[id]/page", "/api/auth/[...nextauth]/route", "/_not-found/page", "/proxy", "/"])(
    "uses a route pattern the filter keeps: %s",
    (routePath) => {
      captureServerRequestError(new Error("boom"), request, { ...context, routePath });

      expect(filterSentryEvent({ tags: tags() }).tags).toMatchObject({ routePath });
    },
  );

  it.each([new Error("boom"), "boom", null, undefined, { digest: 42 }])("sets no digest tag for %s", (error) => {
    captureServerRequestError(error, request, context);

    expect(tags()).not.toHaveProperty("digest");
  });

  it("does nothing without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

    captureServerRequestError(new Error("boom"), request, context);

    expect(Sentry.withScope).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it("does not throw when the SDK throws, and logs no detail", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    capture.mockImplementation(() => {
      throw new Error("secret detail");
    });

    expect(() => captureServerRequestError(new Error("boom"), request, context)).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).not.toContain("secret detail");
  });
});
