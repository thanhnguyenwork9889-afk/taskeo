import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { reportServerError } from "./report-server-error";

const scope = vi.hoisted(() => ({ setTag: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({
  withScope: vi.fn((run: (current: typeof scope) => void) => run(scope)),
  captureException: vi.fn(),
  flush: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));

const DSN = "https://abc@o1.ingest.sentry.io/2";
const CONTEXT = "GET /api/tasks/[id]";
const capture = vi.mocked(Sentry.captureException);
const flush = vi.mocked(Sentry.flush);
const keepAlive = vi.mocked(after);

/** Chờ promise đã đưa cho `after()`; reject thì test đỏ. */
async function flushed(): Promise<unknown> {
  return keepAlive.mock.calls[0]?.[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  capture.mockReset();
  flush.mockReset().mockResolvedValue(true);
  keepAlive.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("reportServerError", () => {
  it("does nothing without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

    reportServerError(new Error("x"), CONTEXT);

    expect(Sentry.withScope).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(flush).not.toHaveBeenCalled();
    expect(keepAlive).not.toHaveBeenCalled();
  });

  it("captures the error once with context and runtime tags", () => {
    const error = new Error("x");

    reportServerError(error, CONTEXT);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(error);
    expect(scope.setTag.mock.calls).toEqual([
      ["context", CONTEXT],
      ["runtime", "nodejs"],
    ]);
  });

  it("keeps the function alive until the event is flushed", async () => {
    reportServerError(new Error("x"), CONTEXT);

    expect(keepAlive).toHaveBeenCalledTimes(1);
    await flushed();
    expect(flush).toHaveBeenCalledWith(2000);
  });

  it("does not throw or reject when flush fails", async () => {
    flush.mockRejectedValue(new Error("network"));

    reportServerError(new Error("x"), CONTEXT);

    await expect(flushed()).resolves.toBeUndefined();
  });

  it("stays silent outside a request scope", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    keepAlive.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope");
    });

    expect(() => reportServerError(new Error("x"), CONTEXT)).not.toThrow();
    expect(capture).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it("does not throw when the SDK throws, and logs no detail", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    capture.mockImplementation(() => {
      throw new Error("secret detail");
    });

    expect(() => reportServerError(new Error("x"), CONTEXT)).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).not.toContain("secret detail");
  });
});

/** Tag `context` sai mẫu bị bộ lọc bỏ âm thầm, nên đối chiếu mọi chuỗi route đang truyền. */
describe("handleUnexpected contexts in app/api", () => {
  const apiDir = join(process.cwd(), "src/app/api");
  const contexts = readdirSync(apiDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("route.ts"))
    .flatMap((file) => {
      const source = readFileSync(join(apiDir, file), "utf8");
      return [...source.matchAll(/handleUnexpected\(\s*\w+,\s*([^)]*?)\s*\)/g)].map((match) => match[1]);
    });

  it("finds the call sites", () => {
    expect(contexts.length).toBeGreaterThan(0);
  });

  it.each([...new Set(contexts)])("%s survives the event filter", (argument) => {
    const context = /^"([^"]*)"$/.exec(argument)?.[1];

    expect(context).toBeDefined();
    expect(filterSentryEvent({ tags: { context } }).tags).toEqual({ context });
  });
});
