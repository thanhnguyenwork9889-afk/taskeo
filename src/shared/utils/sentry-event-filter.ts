/**
 * Bộ lọc `beforeSend` của Sentry, dùng chung server và client. Dựng event mới theo danh sách cho
 * phép (cùng luật T051): tên / mã lỗi, vị trí trong code, ngữ cảnh do code đặt, môi trường và phiên
 * bản. Trường không nêu ở đây thì không được gửi đi.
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
}

export interface SentryHintLike {
  originalException?: unknown;
}

type Fields = Record<string, unknown>;

const EVENT_ID_PATTERN = /^[a-f0-9]{32}$/;
const LEVEL_PATTERN = /^(fatal|error|warning|log|info|debug)$/;
const WORDS_PATTERN = /^[a-z]{1,16}(-[a-z]{1,16}){0,2}$/;
const RELEASE_PATTERN = /^[a-f0-9]{7,40}$/;

const ROUTE_SEGMENT = String.raw`(?:[a-z0-9_-]{1,40}|\[{1,2}(?:\.\.\.)?[A-Za-z]{1,32}\]{1,2}|\([a-z-]{1,32}\)|@[a-z]{1,32})`;
const ROUTE_PATTERN = new RegExp(`^/(?:${ROUTE_SEGMENT}(?:/${ROUTE_SEGMENT}){0,11})?$`);

/**
 * Câu tiếng Việt không phân biệt được với tiêu đề công việc bằng mẫu, nên chỉ nhận đúng các chuỗi
 * code truyền cho `keepAliveAfterResponse`. Thêm lời gọi mới thì thêm vào đây.
 */
const AFTER_RESPONSE_CONTEXTS: ReadonlySet<string> = new Set([
  "Không xoá được token Google đã bị thu hồi",
  "Không dọn được thư mục Drive của dự án đã xoá",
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
const FUNCTION_PATTERN = /^[A-Za-z0-9_$.<>[\]() /:-]+$/;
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

function codeLocation(value: unknown, pattern: RegExp, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.split(/[?#]/, 1)[0];
  if (text.length > maxLength || EMAIL_PATTERN.test(text)) return undefined;
  return matching(text, pattern);
}

function position(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined;
}

function flag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function filterFrame(raw: unknown): Fields {
  const frame = asFields(raw);
  return defined({
    filename: codeLocation(frame.filename, FILENAME_PATTERN, MAX_FILENAME_LENGTH),
    function: codeLocation(frame.function, FUNCTION_PATTERN, MAX_FUNCTION_LENGTH),
    lineno: position(frame.lineno),
    colno: position(frame.colno),
    in_app: flag(frame.in_app),
  });
}

function filterException(raw: unknown): Fields {
  const exception = asFields(raw);
  const mechanism = asFields(exception.mechanism);
  const safeMechanism = defined({ type: matching(mechanism.type, NAME_PATTERN), handled: flag(mechanism.handled) });
  const frames = asList(asFields(exception.stacktrace).frames);
  return defined({
    type: matching(exception.type, NAME_PATTERN) ?? "Error",
    mechanism: Object.keys(safeMechanism).length > 0 ? safeMechanism : undefined,
    stacktrace: frames.length > 0 ? { frames: frames.map(filterFrame) } : undefined,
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
 * Kiểu trả về giữ nguyên kiểu đầu vào để gán thẳng làm `beforeSend`; thực tế kết quả chỉ là tập con
 * các trường (mọi trường của event Sentry bị bỏ đều là tuỳ chọn).
 */
export function filterSentryEvent<E extends SentryEventLike>(event: E, hint?: SentryHintLike): E {
  const values = asList(asFields(event.exception).values);
  return defined({
    event_id: matching(event.event_id, EVENT_ID_PATTERN),
    timestamp: Number.isFinite(event.timestamp) ? event.timestamp : undefined,
    level: matching(event.level, LEVEL_PATTERN),
    platform: matching(event.platform, WORDS_PATTERN),
    environment: matching(event.environment, WORDS_PATTERN),
    release: matching(event.release, RELEASE_PATTERN),
    exception: values.length > 0 ? { values: values.map(filterException) } : undefined,
    tags: filterTags(event.tags, hint?.originalException),
  }) as E;
}

/** `beforeBreadcrumb`: không giữ breadcrumb nào. */
export function dropBreadcrumb(): null {
  return null;
}
