/**
 * Bộ lọc `beforeSend` của Sentry, dùng chung server và client. Dựng event mới theo danh sách cho
 * phép (cùng luật T051): tên / mã lỗi, vị trí trong code, ngữ cảnh do code đặt, môi trường và phiên
 * bản. Trường không nêu ở đây thì không được gửi đi.
 *
 * Frame cũng là dữ liệu chưa tin cậy: SDK tách frame từ `error.stack`, nên các dòng của
 * `error.message` có thể thành frame. Thà mất frame còn hơn lộ.
 */
import { errorCodeOf, matching, NAME_PATTERN } from "./error-fields";

/** Kiểu cấu trúc của event Sentry: mọi trường đều là dữ liệu chưa tin cậy. */
export interface SentryEventLike {
  event_id?: unknown;
  timestamp?: unknown;
  level?: unknown;
  platform?: unknown;
  environment?: unknown;
  release?: unknown;
  exception?: unknown;
  tags?: unknown;
  debug_meta?: unknown;
}

export interface SentryHintLike {
  originalException?: unknown;
}

type Fields = Record<string, unknown>;

const EVENT_ID_PATTERN = /^[a-f0-9]{32}$/;
const LEVEL_PATTERN = /^(fatal|error|warning|log|info|debug)$/;
const WORDS_PATTERN = /^[a-z]{1,16}(-[a-z]{1,16}){0,2}$/;
const RELEASE_PATTERN = /^[a-f0-9]{7,40}$/;
const DEBUG_ID_PATTERN = /^[a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12}$/i;

const ROUTE_SEGMENT = String.raw`(?:[a-z0-9_-]{1,40}|\[{1,2}(?:\.\.\.)?[A-Za-z]{1,32}\]{1,2}|\([a-z-]{1,32}\)|@[a-z]{1,32})`;
const ROUTE_PATTERN = new RegExp(`^/(?:${ROUTE_SEGMENT}(?:/${ROUTE_SEGMENT}){0,11})?$`);

/**
 * Câu tiếng Việt không phân biệt được với tiêu đề công việc bằng mẫu, nên chỉ nhận đúng các chuỗi
 * code truyền cho `keepAliveAfterResponse`. Thêm lời gọi mới thì thêm vào đây.
 */
const AFTER_RESPONSE_CONTEXTS: ReadonlySet<string> = new Set([
  "Không xoá được token Google đã bị thu hồi",
  "Không dọn được thư mục Drive của dự án đã xoá",
  "Không gỡ được thư mục Drive của không gian đã xoá",
  "Không xoá được sự kiện lịch của không gian đã xoá",
]);
/** `POST /api/tasks/[id]` (handleUnexpected). */
const API_CONTEXT_PATTERN = new RegExp(`^(?:GET|POST|PUT|PATCH|DELETE) (?=/api/)/(?:${ROUTE_SEGMENT}/?){1,12}$`);
/** `[auth][error]`, `[tasks] POST`. */
const BRACKET_CONTEXT_PATTERN = /^(?:\[[a-z-]{1,24}\]){1,2}(?: (?:GET|POST|PUT|PATCH|DELETE))?$/;

const TAG_RULES: Readonly<Record<string, (value: string) => boolean>> = {
  context: (value) =>
    AFTER_RESPONSE_CONTEXTS.has(value) || API_CONTEXT_PATTERN.test(value) || BRACKET_CONTEXT_PATTERN.test(value),
  runtime: (value) => /^(nodejs|edge|browser|server|client)$/.test(value),
  routeType: (value) => WORDS_PATTERN.test(value),
  routePath: (value) => ROUTE_PATTERN.test(value),
  boundary: (value) => WORDS_PATTERN.test(value),
  digest: (value) => /^\d{1,20}$/.test(value),
};

const MAX_FILENAME_LENGTH = 300;
const MAX_FUNCTION_LENGTH = 128;
/** Chỉ ASCII: xuống dòng, dấu nháy, `=`, chữ có dấu đều làm bỏ cả trường. */
const FILENAME_PATTERN = /^[A-Za-z0-9_$.\-/\\:@()[\]{}<>%+~ ]+$/;
const FUNCTION_PATTERN = /^[A-Za-z0-9_$.#<>[\]() /:-]+$/;
/** Dạng vị trí code. Không có `*-extension:` nên frame của tiện ích trình duyệt bị bỏ. */
const LOCATION_PATTERN = /^(?:\/|[A-Za-z]:[\\/]|\\\\|(?:https?|file|app|blob|webpack|webpack-internal|turbopack):|node:|<anonymous>$)/;
/** Tên miền kết thúc bằng chữ, nên `next@16.4.0` trong đường dẫn pnpm không bị coi là email. */
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

function asFields(value: unknown): Fields {
  return typeof value === "object" && value !== null ? (value as Fields) : {};
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Bỏ các trường `undefined` để event gửi đi không có khoá rỗng. */
function defined(fields: Fields): Fields {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

/** Đủ cho chuỗi `cause` mà SDK đọc; chặn vòng lặp và chuỗi quá dài. */
const MAX_CAUSE_DEPTH = 10;
const MAX_CHAIN_NODES = 100;
/** `Tên: ` hoặc kiểu Node `Tên [MÃ]: ` ở đầu stack V8. */
const HEADER_PREFIX_PATTERN = /^[\w$.]+(?: \[\w+\])?: /;
const EMPTY_HEADER_PATTERN = /^[\w$.]+(?: \[\w+\])?(?:: )?$/;
/** Stack của Firefox / Safari không có dòng tiêu đề: dòng đầu đã là frame. */
const FIRST_LINE_FRAME_PATTERN = /(?::\d+:\d+|\[native code\])\s*$/;

/** Đọc thuộc tính của giá trị chưa tin cậy: getter ném lỗi thì coi như không có. */
function read(source: unknown, key: string): unknown {
  try {
    return asFields(source)[key];
  } catch {
    return undefined;
  }
}

/** Parser chỉ bỏ dòng đầu của stack, nên phải biết chắc message kết thúc ở đâu (xem core/error-summary). */
function isStackReliable(stack: string, message: string): boolean {
  const firstLine = stack.split("\n", 1)[0];
  if (message === "") return stack === "" || EMPTY_HEADER_PATTERN.test(firstLine) || FIRST_LINE_FRAME_PATTERN.test(firstLine);
  const prefix = HEADER_PREFIX_PATTERN.exec(stack)?.[0];
  if (prefix === undefined) return stack === "" || FIRST_LINE_FRAME_PATTERN.test(firstLine);
  if (!stack.startsWith(message, prefix.length)) return false;
  const rest = stack.slice(prefix.length + message.length);
  return rest === "" || rest.startsWith("\n");
}

/** Những giá trị SDK có thể lấy message / stack từ đó. */
function linkedValues(value: unknown): unknown[] {
  if (typeof value !== "object" || value === null) return [];
  const errors = asList(read(value, "errors")).slice(0, MAX_CHAIN_NODES);
  // Object thường chứa Error: SDK lấy message và stack của Error đó.
  const properties = value instanceof Error ? [] : Object.keys(value).map((key) => read(value, key));
  return [read(value, "cause"), ...errors, ...properties.filter((property) => property instanceof Error)];
}

function readErrorChain(root: unknown): { messages: string[]; reliable: boolean } {
  const messages: string[] = [];
  const queue: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  let reliable = true;
  for (let index = 0; index < queue.length && index < MAX_CHAIN_NODES; index++) {
    const { value, depth } = queue[index];
    const message = typeof value === "string" ? value : read(value, "message");
    const stack = read(value, "stack");
    if (typeof message === "string") messages.push(message);
    if (typeof stack === "string") reliable &&= typeof message === "string" && isStackReliable(stack, message);
    if (depth < MAX_CAUSE_DEPTH) queue.push(...linkedValues(value).map((next) => ({ value: next, depth: depth + 1 })));
  }
  return { messages, reliable };
}

function decodeRuns(text: string, decode: (run: string) => string): string {
  return text.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decode(run);
    } catch {
      return run;
    }
  });
}

/** Như regex `(error: (.*))` của SDK nhưng tuyến tính: regex đó chậm bậc hai với dòng rất dài. */
function unwrapErrorLine(line: string): string {
  const marker = "(error: ";
  const start = line.indexOf(marker);
  const end = line.lastIndexOf(")");
  if (start < 0 || end < start + marker.length) return line;
  return line.slice(0, start) + line.slice(start + marker.length, end) + line.slice(end + 1);
}

/**
 * Các dạng parser có thể biến một đoạn message thành: nguyên văn, giải mã URI (parser Node), và bỏ
 * `(error: …)` (parser webpack của SDK).
 */
function variants(text: string): string[] {
  const unwrapped = text
    .split("\n")
    .map(unwrapErrorLine)
    .join("\n");
  const forms = [text, unwrapped].flatMap((form) => [form, decodeRuns(form, decodeURI), decodeRuns(form, decodeURIComponent)]);
  return [...new Set(forms)];
}

/** `null` khi chuỗi `%XX` hỏng. */
function decoded(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

function codeText(value: unknown, pattern: RegExp, maxLength: number): string | undefined {
  if (typeof value !== "string" || value.length > maxLength) return undefined;
  const plain = decoded(value);
  if (plain === null || EMAIL_PATTERN.test(value) || EMAIL_PATTERN.test(plain)) return undefined;
  return matching(value, pattern);
}

function position(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : undefined;
}

function flag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/** `null`: bỏ cả frame (không chắc đó là vị trí trong code). */
function filterFrame(raw: unknown, isFromMessage: (text: string) => boolean): Fields | null {
  const frame = asFields(raw);
  const path = typeof frame.filename === "string" ? frame.filename.split(/[?#]/, 1)[0] : undefined;
  const filename = codeText(path, FILENAME_PATTERN, MAX_FILENAME_LENGTH);
  const lineno = position(frame.lineno);
  const colno = position(frame.colno);
  if (filename === undefined || lineno === undefined || colno === undefined) return null;
  if (!LOCATION_PATTERN.test(filename) || isFromMessage(filename)) return null;

  const name = codeText(frame.function, FUNCTION_PATTERN, MAX_FUNCTION_LENGTH);
  return defined({
    filename,
    function: name === undefined || isFromMessage(name) ? undefined : name,
    lineno,
    colno,
    in_app: flag(frame.in_app),
  });
}

/**
 * `debug_meta` nối file đã nén với source map đã upload (T097). Chỉ giữ ảnh kiểu `sourcemap` của **đúng các file còn
 * trong frame đã lọc**: `code_file` vì thế đã qua mọi kiểm tra của `filterFrame`, `debug_id` phải có dạng UUID.
 */
function filterDebugMeta(raw: unknown, exceptions: Fields[]): Fields | undefined {
  const kept = new Set(
    exceptions.flatMap((exception) => asList(asFields(exception.stacktrace).frames).map((frame) => asFields(frame).filename)),
  );
  const images = asList(asFields(raw).images).flatMap((item) => {
    const image = asFields(item);
    const codeFile = typeof image.code_file === "string" ? image.code_file.split(/[?#]/, 1)[0] : undefined;
    const debugId = matching(image.debug_id, DEBUG_ID_PATTERN);
    if (image.type !== "sourcemap" || codeFile === undefined || debugId === undefined || !kept.has(codeFile)) return [];
    return [{ type: "sourcemap", code_file: codeFile, debug_id: debugId }];
  });
  return images.length > 0 ? { images } : undefined;
}

function filterException(raw: unknown, isFromMessage: (text: string) => boolean): Fields {
  const exception = asFields(raw);
  const mechanism = asFields(exception.mechanism);
  const safeMechanism = defined({ type: matching(mechanism.type, NAME_PATTERN), handled: flag(mechanism.handled) });
  const frames = asList(asFields(exception.stacktrace).frames)
    .map((frame) => filterFrame(frame, isFromMessage))
    .filter((frame) => frame !== null);
  return defined({
    type: matching(exception.type, NAME_PATTERN) ?? "Error",
    mechanism: Object.keys(safeMechanism).length > 0 ? safeMechanism : undefined,
    stacktrace: frames.length > 0 ? { frames } : undefined,
  });
}

function filterTags(raw: unknown, originalException: unknown): Fields | undefined {
  const tags = asFields(raw);
  const allowed = Object.entries(TAG_RULES).map(([key, isAllowed]) => {
    const value = tags[key];
    return [key, typeof value === "string" && isAllowed(value) ? value : undefined];
  });
  const result = defined({ ...Object.fromEntries(allowed), "error.code": errorCodeOf(originalException) });
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Hàm kiểm một chuỗi của frame có nằm trong message nào không. Không chắc message kết thúc ở đâu
 * trong stack thì coi mọi chuỗi là của message (bỏ hết frame).
 */
function messageMatcher(values: unknown[], originalException: unknown): (text: string) => boolean {
  const chain = readErrorChain(originalException);
  if (!chain.reliable) return () => true;
  const messages = [...values.map((value) => asFields(value).value), ...chain.messages];
  const haystack = messages.flatMap((message) => (typeof message === "string" ? variants(message) : []));
  return (text) => {
    const needles = variants(text);
    return haystack.some((message) => needles.some((needle) => message.includes(needle)));
  };
}

/**
 * Lớp lỗi của Auth.js bị nén tên trên bản build (`name` thành vd. "P"), còn `type` là chuỗi cố định.
 * Chỉ áp cho sự kiện của logger Auth.js; lỗi được gửi là phần tử cuối của `values`.
 */
function withAuthType(values: Fields[], context: unknown, originalException: unknown): Fields[] {
  const type = matching(asFields(originalException).type, NAME_PATTERN);
  if (context !== "[auth][error]" || type === undefined) return values;
  return values.map((value, index) => (index === values.length - 1 ? { ...value, type } : value));
}

/**
 * Kiểu trả về giữ nguyên kiểu đầu vào để gán thẳng làm `beforeSend`; thực tế kết quả chỉ là tập con
 * các trường (mọi trường của event Sentry bị bỏ đều là tuỳ chọn).
 */
export function filterSentryEvent<E extends SentryEventLike>(event: E, hint?: SentryHintLike): E {
  const values = asList(asFields(event.exception).values);
  const isFromMessage = messageMatcher(values, hint?.originalException);
  const filtered = values.map((value) => filterException(value, isFromMessage));
  const tags = filterTags(event.tags, hint?.originalException);
  return defined({
    event_id: matching(event.event_id, EVENT_ID_PATTERN),
    timestamp: Number.isFinite(event.timestamp) ? event.timestamp : undefined,
    level: matching(event.level, LEVEL_PATTERN),
    platform: matching(event.platform, WORDS_PATTERN),
    environment: matching(event.environment, WORDS_PATTERN),
    release: matching(event.release, RELEASE_PATTERN),
    exception:
      filtered.length > 0 ? { values: withAuthType(filtered, tags?.context, hint?.originalException) } : undefined,
    tags,
    debug_meta: filterDebugMeta(event.debug_meta, filtered),
  }) as E;
}

/** `beforeBreadcrumb`: không giữ breadcrumb nào. */
export function dropBreadcrumb(): null {
  return null;
}
