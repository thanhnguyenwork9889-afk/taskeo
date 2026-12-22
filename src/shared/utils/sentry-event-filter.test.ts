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
    "Không gỡ được thư mục Drive của không gian đã xoá",
    "Không xoá được sự kiện lịch của không gian đã xoá",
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

  it("chỉ cắt query / hash ở filename, giữ '#' của method private", () => {
    const result = onlyFrame({ filename: "https://app.test/a.js?dpl=abc#x", function: "TaskStore.#save" });

    expect(result).toMatchObject({ filename: "https://app.test/a.js", function: "TaskStore.#save" });
  });

  it.each(["", "a\nb", `/${"a".repeat(300)}`, `tệp ${TITLE}`, `/tmp/${EMAIL}`, 42])("bỏ cả frame khi filename là %j", (filename) => {
    expect(onlyFrame({ filename })).toBeUndefined();
  });

  it.each(["", "a\nb", "a".repeat(129), `hàm ${TITLE}`, EMAIL, "load?abc", 42])("chỉ bỏ function %j", (name) => {
    expect(onlyFrame({ function: name })).toEqual({
      filename: "/var/task/.next/server/chunks/a.js",
      lineno: 12,
      colno: 5,
      in_app: true,
    });
  });
});

describe("filterSentryEvent · R1 frame dựng từ message", () => {
  it.each([undefined, 0, -1, 1.5, "12"])("bỏ frame khi lineno hoặc colno là %j", (value) => {
    expect(onlyFrame({ lineno: value })).toBeUndefined();
    expect(onlyFrame({ colno: value })).toBeUndefined();
  });

  it.each([
    "Highlands with Nam about layoffs",
    "ya29.a0AfH6SMBxFake",
    "Customer Acme merger plan",
    "see /Ke hoach",
    "chrome-extension://abcdef/content.js",
    "moz-extension://abcdef/content.js",
    "safari-web-extension:https://app.test/a.js",
  ])("bỏ frame khi filename không phải vị trí code: %s", (filename) => {
    expect(onlyFrame({ filename })).toBeUndefined();
  });

  it.each(["/srv/app.js", "C:/app/a.js", "file:///srv/a.js", "app:///_next/a.js", "blob:https://app.test/1-2", "turbopack:///[project]/a.ts"])(
    "giữ frame thật %s",
    (filename) => {
      expect(onlyFrame({ filename })?.filename).toBe(filename);
    },
  );

  const PATH = "/Ke hoach sa thai/Nam";

  function withMessage(value: unknown, originalException?: unknown, overrides: Record<string, unknown> = { filename: PATH }) {
    const event = { exception: { values: [{ type: "Error", value, stacktrace: { frames: [frame(overrides)] } }] } };
    return run(event, { originalException }).exception?.values?.[0]?.stacktrace;
  }

  function errorWith(message: string, extra: object = {}) {
    return Object.assign(new Error(message), extra);
  }

  it.each([
    ["exception.values[].value", `see ${PATH}`, undefined],
    ["originalException là chuỗi", "", `see ${PATH}`],
    ["object có message", "", { message: `see ${PATH}` }],
    ["cause lồng", "", errorWith("outer", { cause: errorWith("mid", { cause: errorWith(`see ${PATH}`) }) })],
    ["cause là chuỗi", "", errorWith("outer", { cause: `see ${PATH}` })],
    ["AggregateError.errors", "", new AggregateError([errorWith(`see ${PATH}`)], "many")],
    ["Error nằm trong object", "", { inner: errorWith(`see ${PATH}`) }],
    ["bản URI đã encode", `see ${encodeURI(PATH)}`, undefined],
    ["bản encodeURIComponent", `see ${encodeURIComponent(PATH)}`, undefined],
    ["message có (error: …) kiểu webpack", "at /Ke (error: hoach sa thai/Nam)", undefined],
  ])("bỏ frame khi filename nằm trong message: %s", (_label, value, originalException) => {
    expect(withMessage(value, originalException)).toBeUndefined();
  });

  it("filename đã encode mà message ở dạng thường cũng bị bỏ", () => {
    expect(withMessage(`see ${PATH}`, undefined, { filename: encodeURI(PATH) })).toBeUndefined();
  });

  it("function nằm trong message thì chỉ bỏ function", () => {
    const result = withMessage("cannot createTask", undefined, {});

    expect(result?.frames?.[0]).toMatchObject({ filename: "/var/task/.next/server/chunks/a.js", lineno: 12 });
    expect(result?.frames?.[0]).not.toHaveProperty("function");
  });

  it.each([
    ["message bị đổi sau khi tạo stack", Object.assign(errorWith("cũ"), { stack: "Error: cũ\n    at x", message: "mới" })],
    ["message bị xoá sau khi tạo stack", Object.assign(errorWith(""), { stack: "Error: cũ\n    at x" })],
    ["dòng tiêu đề không nhận ra", Object.assign(errorWith("mới"), { stack: "Tên lạ: cũ\n    at x" })],
  ])("không định được chỗ message kết thúc trong stack thì bỏ mọi frame: %s", (_label, error) => {
    expect(withMessage("", error, {})).toBeUndefined();
  });

  it.each([
    ["V8", errorWith("boom")],
    ["message rỗng", errorWith("")],
    ["gecko không có dòng tiêu đề", Object.assign(errorWith("boom"), { stack: "f@https://app.test/a.js:1:2\n" })],
  ])("stack bình thường thì giữ frame: %s", (_label, error) => {
    expect(withMessage("", error, {})?.frames).toEqual([frame()]);
  });

  it("chuỗi cause vòng, quá sâu hoặc getter ném lỗi không làm bộ lọc ném", () => {
    const loop = errorWith("loop");
    Object.assign(loop, { cause: loop });
    const hostile = {
      get message(): string {
        throw new Error("getter");
      },
    };
    let deep = errorWith("đáy");
    for (let i = 0; i < 5_000; i++) deep = errorWith("tầng", { cause: deep });

    for (const originalException of [loop, hostile, deep]) {
      expect(() => withMessage("", originalException, {})).not.toThrow();
    }
  });
});

describe("filterSentryEvent · R9 email mã hoá", () => {
  it.each(["https://app.test/x/nam%40gmail.com", "https://app.test/x/%E0%A4%A"])("bỏ frame có filename %s", (filename) => {
    expect(onlyFrame({ filename })).toBeUndefined();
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

describe("filterSentryEvent with a huge single-line message", () => {
  it("stays fast on repeated unclosed (error: markers", () => {
    const value = "(error: ".repeat(80_000);
    const started = performance.now();

    filterSentryEvent({ exception: { values: [{ type: "Error", value }] } });

    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("filterSentryEvent with a minified Auth.js error", () => {
  const event = (context: string) => ({ exception: { values: [{ type: "P" }] }, tags: { context } });
  const originalException = Object.assign(new Error("secret"), { type: "MissingSecret" });

  it("names the Auth.js error by its type", () => {
    const result = filterSentryEvent(event("[auth][error]"), { originalException });

    expect(result.exception).toEqual({ values: [{ type: "MissingSecret" }] });
  });

  it("ignores the type property outside the Auth.js logger", () => {
    const result = filterSentryEvent(event("[tasks] POST"), { originalException });

    expect(result.exception).toEqual({ values: [{ type: "P" }] });
  });
});

describe("debug_meta của source map (T097)", () => {
  const FILE = "https://app.example/_next/static/chunks/abc.js";
  const ID = "11111111-2222-4333-8444-555555555555";
  const image = (patch: Record<string, unknown> = {}) => ({ type: "sourcemap", code_file: FILE, debug_id: ID, ...patch });
  const eventWith = (images: unknown[]) => ({
    exception: { values: [{ type: "Error", stacktrace: { frames: [{ filename: FILE, lineno: 1, colno: 2 }] } }] },
    debug_meta: { images },
  });
  const debugMeta = (images: unknown[]) => filterSentryEvent(eventWith(images)).debug_meta;

  it("giữ ảnh sourcemap của file có trong frame, chỉ ba trường", () => {
    expect(debugMeta([image({ extra: "x" })])).toEqual({ images: [image()] });
  });

  it("bỏ phần sau dấu ? giống frame", () => {
    expect(debugMeta([image({ code_file: `${FILE}?dpl=1` })])).toEqual({ images: [image()] });
  });

  it.each([
    ["file không có trong frame", { code_file: "https://app.example/other.js" }],
    ["debug_id không phải UUID", { debug_id: "người dùng@example.com" }],
    ["kiểu ảnh khác", { type: "macho" }],
    ["code_file không phải chuỗi", { code_file: 5 }],
  ])("bỏ ảnh khi %s", (_label, patch) => {
    expect(debugMeta([image(patch)])).toBeUndefined();
  });

  it("không có debug_meta thì không thêm khoá", () => {
    expect(filterSentryEvent({ level: "error" })).not.toHaveProperty("debug_meta");
  });
});
