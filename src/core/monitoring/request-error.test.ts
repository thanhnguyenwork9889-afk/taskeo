import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { markReported } from "./reported-mark";
import { captureServerRequestError } from "./request-error";

const scope = vi.hoisted(() => ({ setTag: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({
  withScope: vi.fn((callback: (value: typeof scope) => void) => callback(scope)),
  captureRequestError: vi.fn(),
  flush: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));

const capture = vi.mocked(Sentry.captureRequestError);
const flush = vi.mocked(Sentry.flush);
const keepAlive = vi.mocked(after);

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
    flush.mockReset().mockResolvedValue(true);
    keepAlive.mockReset();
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
    expect(flush).not.toHaveBeenCalled();
  });

  it("resolves only after the event is flushed", async () => {
    let finishFlush = (): void => {};
    flush.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finishFlush = () => resolve(true);
      }),
    );
    let settled = false;

    const pending = Promise.resolve(captureServerRequestError(new Error("boom"), request, context)).then(() => {
      settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(flush).toHaveBeenCalledExactlyOnceWith(2000);
    expect(capture.mock.invocationCallOrder[0]).toBeLessThan(flush.mock.invocationCallOrder[0]);
    expect(settled).toBe(false);
    finishFlush();
    await pending;
    expect(settled).toBe(true);
  });

  // Đường render của Next không await hook: `after()` giữ hàm serverless sống.
  it("also hands the flush to after() before the first await", () => {
    void captureServerRequestError(new Error("boom"), request, context);

    expect(keepAlive).toHaveBeenCalledExactlyOnceWith(expect.any(Promise));
  });

  it("still waits for the flush outside a request scope", async () => {
    keepAlive.mockImplementation(() => {
      throw new Error("outside a request scope");
    });

    await expect(captureServerRequestError(new Error("boom"), request, context)).resolves.toBeUndefined();

    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("does not reject when the flush fails", async () => {
    flush.mockRejectedValue(new Error("secret detail"));

    await expect(captureServerRequestError(new Error("boom"), request, context)).resolves.toBeUndefined();
  });

  it("does not reject when the SDK throws, and logs no detail", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    capture.mockImplementation(() => {
      throw new Error("secret detail");
    });

    await expect(captureServerRequestError(new Error("boom"), request, context)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).not.toContain("secret detail");
  });
});
