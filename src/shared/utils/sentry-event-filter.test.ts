import type { BrowserOptions } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { dropBreadcrumb, filterSentryEvent, type SentryEventLike, type SentryHintLike } from "./sentry-event-filter";

const EMAIL = "bi-mat@example.com";
const TOKEN = "ya29.a0AfB_SECRET-token";
const TITLE = "Gửi báo giá cho khách hàng Minh";
const SECRETS = [EMAIL, TOKEN, TITLE];
const LEAK = `${EMAIL} ${TOKEN} ${TITLE}`;

interface FilteredEvent extends SentryEventLike {
  exception?: { values?: { type?: string; stacktrace?: { frames?: Record<string, unknown>[] } }[] };
  tags?: Record<string, unknown>;
}

/** Đầu vào cố ý sai kiểu; đầu ra đọc theo hình dạng event đã lọc. */
function run(event: object, hint?: SentryHintLike) {
  return filterSentryEvent(event as FilteredEvent, hint);
}

function frame(overrides: Record<string, unknown> = {}) {
  return { filename: "/var/task/.next/server/chunks/a.js", function: "createTask", lineno: 12, colno: 5, in_app: true, ...overrides };
}

function prismaEvent(): SentryEventLike {
  return {
    event_id: "0123456789abcdef0123456789abcdef",
    timestamp: 1_797_379_200,
    level: "error",
    platform: "node",
    environment: "production",
    release: "3d9cd03e6e3df4c9ecb853d9cd03e6e3df4c9ecb",
    exception: {
      values: [
        {
          type: "PrismaClientKnownRequestError",
          value: `Unique constraint failed ${LEAK}`,
          mechanism: { type: "generic", handled: true },
          stacktrace: { frames: [frame()] },
        },
      ],
    },
    tags: { context: "POST /api/tasks", runtime: "nodejs" },
  };
}

function expectNoSecrets(result: unknown) {
  const json = JSON.stringify(result);
  for (const secret of SECRETS) expect(json).not.toContain(secret);
  expect(json).not.toContain("ya29");
  expect(json).not.toContain("@example.com");
}

function onlyFrame(overrides: Record<string, unknown>) {
  const event = { exception: { values: [{ type: "Error", stacktrace: { frames: [frame(overrides)] } }] } };
  return run(event).exception?.values?.[0]?.stacktrace?.frames?.[0];
}

describe("filterSentryEvent · AC2 bỏ nội dung người dùng", () => {
  it("không chuỗi bí mật nào còn lại dù được nhét vào mọi trường bị bỏ", () => {
    const bag = { [EMAIL]: LEAK, note: LEAK };
    const event = {
      event_id: LEAK,
      timestamp: LEAK,
      level: LEAK,
      platform: LEAK,
      environment: TOKEN,
      release: TOKEN,
      sdk: bag,
      message: LEAK,
      logentry: { message: LEAK, params: [LEAK] },
      user: { id: LEAK, email: EMAIL, ip_address: LEAK },
      request: { url: LEAK, headers: bag, cookies: bag, data: LEAK, query_string: LEAK },
      breadcrumbs: [{ message: LEAK, data: bag }],
      extra: bag,
      contexts: { nextjs: bag },
      server_name: LEAK,
      transaction: LEAK,
      fingerprint: [LEAK],
      modules: bag,
      debug_meta: { images: [bag] },
      threads: { values: [bag] },
      exception: {
        values: [
          {
            type: LEAK,
            value: LEAK,
            module: LEAK,
            mechanism: { type: LEAK, handled: LEAK, data: bag, source: LEAK },
            stacktrace: {
              frames: [
                frame({
                  filename: `https://app.test/a.js?token=${TOKEN}&email=${EMAIL}#${TITLE}`,
                  function: `run?${LEAK}`,
                  lineno: LEAK,
                  colno: LEAK,
                  in_app: LEAK,
                  vars: bag,
                  context_line: LEAK,
                  pre_context: [LEAK],
                  post_context: [LEAK],
                  abs_path: LEAK,
                  module: LEAK,
                }),
                frame({ filename: LEAK, function: LEAK }),
              ],
            },
          },
        ],
      },
      tags: {
        [EMAIL]: LEAK,
        unknown: LEAK,
        "error.code": TOKEN,
        context: LEAK,
        runtime: TOKEN,
        routeType: EMAIL,
        routePath: `/api/tasks/${TOKEN}`,
        boundary: TITLE,
        digest: LEAK,
      },
    };

    const result = run(event, { originalException: { code: TOKEN, errorCode: EMAIL, message: LEAK } });

    expectNoSecrets(result);
    expect(result).not.toHaveProperty("tags");
    expect(result.exception?.values?.[0]?.type).toBe("Error");
  });

  it("chỉ giữ các khoá trong danh sách cho phép, không mutate đầu vào", () => {
    const event = { ...prismaEvent(), message: LEAK, user: { email: EMAIL } };
    const before = structuredClone(event);

    const result = run(event);

    expect(event).toEqual(before);
    expect(result).not.toBe(event);
    expect(result.exception).not.toBe(event.exception);
    expect(Object.keys(result).sort()).toEqual(
      ["environment", "event_id", "exception", "level", "platform", "release", "tags", "timestamp"],
    );
    expect(Object.keys(result.exception?.values?.[0] ?? {}).sort()).toEqual(["mechanism", "stacktrace", "type"]);
  });
});

describe("filterSentryEvent · AC3 giữ thông tin để sửa lỗi", () => {
  it("giữ type, error.code, frame và tag context", () => {
    const result = run(prismaEvent(), { originalException: { code: "P2002" } });

    expect(result.exception?.values?.[0]).toEqual({
      type: "PrismaClientKnownRequestError",
      mechanism: { type: "generic", handled: true },
      stacktrace: { frames: [frame()] },
    });
    expect(result.tags).toEqual({ context: "POST /api/tasks", runtime: "nodejs", "error.code": "P2002" });
    expect(result).toMatchObject({
      event_id: "0123456789abcdef0123456789abcdef",
      timestamp: 1_797_379_200,
      level: "error",
      environment: "production",
    });
  });

  it("lấy errorCode khi originalException không phải Error", () => {
    const result = run({}, { originalException: { errorCode: "P1001" } });

    expect(result.tags).toEqual({ "error.code": "P1001" });
  });

  it.each([undefined, null, "  ", "", 42])("originalException là %j thì không có error.code", (originalException) => {
    expect(run({}, { originalException })).not.toHaveProperty("tags");
  });

  it.each([
    "GET /api/tasks/[id]/files/[driveFileId]",
    "DELETE /api/spaces/[id]",
    "[auth][error]",
    "[tasks] POST",
    "Không xoá được token Google đã bị thu hồi",
    "Không dọn được thư mục Drive của dự án đã xoá",
  ])("giữ context %s", (context) => {
    expect(run({ tags: { context } }).tags).toEqual({ context });
  });

  it.each(["", "   ", TITLE, "GET /api/tasks?q=abc", `[tasks] ${EMAIL}`, "[auth][error]\nabc"])(
    "bỏ context %j",
    (context) => {
      expect(run({ tags: { context } })).not.toHaveProperty("tags");
    },
  );

  it("giữ các tag đúng mẫu", () => {
    const tags = {
      runtime: "edge",
      routeType: "route",
      routePath: "/api/tasks/[id]",
      boundary: "global-error",
      digest: "2137648921",
    };

    expect(run({ tags }).tags).toEqual(tags);
  });

  it.each(["/", "/(app)/spaces/[spaceId]/page", "/docs/[[...slug]]", "/app/@modal/page"])("giữ routePath %s", (routePath) => {
    expect(run({ tags: { routePath } }).tags).toEqual({ routePath });
  });

  it.each([1234, null, { digest: "1" }])("bỏ tag không phải chuỗi %j", (digest) => {
    expect(run({ tags: { digest } })).not.toHaveProperty("tags");
  });

  it("giữ mọi exception.values của lỗi lồng nhau", () => {
    const event = {
      exception: {
        values: [
          { type: "TypeError", value: LEAK },
          { type: "AuthError", value: LEAK, mechanism: { type: "chained", handled: false } },
        ],
      },
    };

    expect(run(event).exception).toEqual({
      values: [{ type: "TypeError" }, { type: "AuthError", mechanism: { type: "chained", handled: false } }],
    });
  });

  it.each([{}, { message: LEAK }, { exception: {} }, { exception: null }])("không có exception: %j", (event) => {
    const result = run(event);

    expect(result).not.toHaveProperty("exception");
    expectNoSecrets(result);
  });
});

describe("filterSentryEvent · frame", () => {
  it.each([
    "/var/task/node_modules/.pnpm/next@16.4.0_react@19.3.0/node_modules/next/dist/server.js",
    "C:\\Users\\dev\\Documents\\app\\.next\\server\\app\\api\\tasks\\[id]\\route.js",
    "https://app.test/_next/static/chunks/app/(app)/tasks/%5Bid%5D/page-1a2b.js",
    "webpack-internal:///(rsc)/./src/core/http/api-response.ts",
    "node:internal/process/task_queues",
    "<anonymous>",
  ])("giữ filename %s", (filename) => {
    expect(onlyFrame({ filename })?.filename).toBe(filename);
  });

  it.each(["Object.<anonymous>", "async Promise.all (index 0)", "new Foo", "Module.GET [as handler]"])(
    "giữ function %s",
    (name) => {
      expect(onlyFrame({ function: name })?.function).toBe(name);
    },
  );

  it("bỏ query và hash", () => {
    const result = onlyFrame({ filename: "https://app.test/a.js?dpl=abc#x", function: "load?abc" });

    expect(result).toMatchObject({ filename: "https://app.test/a.js", function: "load" });
  });

  it.each(["", "a\nb", "a".repeat(301), `tệp ${TITLE}`, `/tmp/${EMAIL}`, 42])("bỏ filename/function %j", (value) => {
    const result = onlyFrame({ filename: value, function: value });

    expect(result).toEqual({ lineno: 12, colno: 5, in_app: true });
  });
});

describe("Sentry options", () => {
  it("gán được làm beforeSend và beforeBreadcrumb", () => {
    const beforeSend: NonNullable<BrowserOptions["beforeSend"]> = filterSentryEvent;
    const beforeBreadcrumb: NonNullable<BrowserOptions["beforeBreadcrumb"]> = dropBreadcrumb;

    expect(beforeSend).toBe(filterSentryEvent);
    expect(beforeBreadcrumb({ message: LEAK })).toBeNull();
  });
});
