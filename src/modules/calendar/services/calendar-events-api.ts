import { isApiTimeoutError, withRequestTimeout } from "@/core/http/api-envelope";
import { API_READ_TIMEOUT_MESSAGE, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isEventColor, safeCalendarLink } from "@/shared/utils/calendar-events";
import type { CalendarRangeEvent, ISODate } from "@/shared/types/types";
import { projectDueDateSchema } from "@/shared/schemas/validation";

// Gọi `GET /api/calendar/events` từ trình duyệt (T021). Không import code server: dạng phản hồi
// `{ data, error }` được kiểm lại ở đây, theo khuôn `modules/dashboard/services/today-calendar-api.ts`.
//
// `CalendarEventsRequestError` là bản chép của `CalendarRequestError` bên `modules/dashboard`
// chứ không import chéo module (quyết định D8, theo tiền lệ đã ghi trong `today-calendar-state.ts`):
// hai lớp dữ liệu gọi hai route khác nhau và được phép tiến hoá riêng.

export const CALENDAR_EVENTS_PATH = "/api/calendar/events";
const FALLBACK_MESSAGE = "Không tải được lịch";
const MALFORMED_MESSAGE = "Phản hồi lịch không hợp lệ";
const MAX_NETWORK_RETRIES = 1;

/** Lỗi khi API trả mã không OK hoặc phản hồi sai hình dạng. */
export class CalendarEventsRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CalendarEventsRequestError";
    this.status = status;
    this.code = code;
  }
}

export interface CalendarEventsParams {
  /** Ngày đầu cửa sổ (inclusive), `YYYY-MM-DD`. */
  from: ISODate;
  /** Ngày cuối cửa sổ (inclusive), `YYYY-MM-DD`. */
  to: ISODate;
  /** Tên múi giờ IANA của thiết bị; rỗng → không gửi, server dùng mặc định. */
  tz: string;
}

/** URL `GET /api/calendar/events`: `from` / `to` luôn gửi, `tz` rỗng thì bỏ; tất cả đã encode. */
export function calendarEventsUrl({ from, to, tz }: CalendarEventsParams): string {
  const search = new URLSearchParams({ from, to });
  const zone = tz.trim();
  if (zone) search.set("tz", zone);
  return `${CALENDAR_EVENTS_PATH}?${search.toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Ngày lịch trong phản hồi: đúng khuôn `YYYY-MM-DD` **và là ngày có thật** (`2026-99-99`,
 * `2026-02-30`, `2026-02-29` đều bị từ chối; `2028-02-29` thì không). Lưới ghép sự kiện vào ô
 * theo đúng chuỗi này và chuẩn hoá bằng `Date.UTC`, nên nếu chỉ kiểm khuôn thì một ngày không
 * tồn tại sẽ lặng lẽ trôi sang ngày khác thay vì bị bắt là phản hồi sai hình dạng.
 *
 * Dùng lại `projectDueDateSchema` như `calendar-params.ts`: cùng regex, cùng phép kiểm ngày có
 * thật, cùng khoảng năm 1900–2100 (`isRealIsoDate` không export). Nó nhận thêm `null` nên phải
 * chặn kiểu chuỗi trước.
 */
function isIsoDate(value: unknown): value is ISODate {
  return typeof value === "string" && projectDueDateSchema.safeParse(value).success;
}

/**
 * 5 trường chuỗi bắt buộc của `CalendarEvent`, `allDay` nếu có phải boolean, `color` phải là một
 * màu trong bảng của `shared/utils/calendar-events` (`color` chảy thẳng vào `style` của thẻ nên không
 * nhận chuỗi lạ), và `date` / `endDate` phải đúng `YYYY-MM-DD`.
 */
function isCalendarRangeEvent(value: unknown): value is CalendarRangeEvent {
  if (!isRecord(value)) return false;
  const texts = [value.id, value.start, value.end, value.title, value.subtitle];
  if (!texts.every((field) => typeof field === "string")) return false;
  if (!isEventColor(value.color)) return false;
  if (!isIsoDate(value.date) || !isIsoDate(value.endDate)) return false;
  if (value.endsAtMidnight !== undefined && typeof value.endsAtMidnight !== "boolean") return false;
  // `htmlLink` đi thẳng vào `href`: phải là URL Google Calendar an toàn, không nhận chuỗi lạ (T087).
  if (value.htmlLink !== undefined && (typeof value.htmlLink !== "string" || safeCalendarLink(value.htmlLink) === null)) return false;
  return value.allDay === undefined || typeof value.allDay === "boolean";
}

/**
 * Một lần đọc cửa sổ lịch (T038). Kiểu riêng của feature, không import từ server: phản hồi được
 * kiểm lại ở đây nên hình dạng phía trình duyệt là thứ đã qua guard.
 */
export interface CalendarEventsPage {
  events: CalendarRangeEvent[];
  /** Server đã đọc tới trần `RANGE_EVENTS_LIMIT` mà Google vẫn còn trang: danh sách bị cắt ở cuối. */
  truncated: boolean;
}

/**
 * `truncated` vắng → `false` (server trước T038 không gửi trường này); có mặt mà không phải boolean
 * (kể cả `null`, `"true"`) → `null` = phản hồi sai hình dạng.
 */
function truncatedFromData(data: Record<string, unknown>): boolean | null {
  if (data.truncated === undefined) return false;
  return typeof data.truncated === "boolean" ? data.truncated : null;
}

/**
 * `{ data: { events: CalendarRangeEvent[], truncated?: boolean } }` → một trang; một phần tử sai
 * hoặc `truncated` sai kiểu → cả phản hồi sai (`null`).
 */
function pageFromBody(body: unknown): CalendarEventsPage | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const { events } = body.data;
  if (!Array.isArray(events)) return null;
  const items: unknown[] = events;
  if (!items.every(isCalendarRangeEvent)) return null;
  const truncated = truncatedFromData(body.data);
  return truncated === null ? null : { events: items, truncated };
}

function errorFromBody(body: unknown, status: number): CalendarEventsRequestError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new CalendarEventsRequestError(message, status, code);
}

/** Đọc JSON; JSON hỏng → `{ ok: false }`. Bị huỷ giữa chừng → ném lại lý do huỷ để TanStack nhận ra. */
async function readBody(response: Response, signal?: AbortSignal): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await response.json() };
  } catch (error) {
    if (signal?.aborted) throw signal.reason ?? error;
    return { ok: false };
  }
}

/**
 * Tải sự kiện trong một cửa sổ ngày qua API, kèm cờ `truncated`. Mã không OK, JSON hỏng hoặc sai
 * hình dạng → `CalendarEventsRequestError`; quá hạn chờ → lỗi `isApiTimeoutError` (xem `withRequestTimeout`).
 */
export async function fetchCalendarEvents(
  params: CalendarEventsParams,
  signal?: AbortSignal,
): Promise<CalendarEventsPage> {
  const send = async (requestSignal: AbortSignal): Promise<CalendarEventsPage> => {
    const response = await fetch(calendarEventsUrl(params), { signal: requestSignal, headers: { Accept: "application/json" } });
    const body = await readBody(response, signal);
    if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
    const page = body.ok ? pageFromBody(body.value) : null;
    if (!page) throw new CalendarEventsRequestError(MALFORMED_MESSAGE, response.status);
    return page;
  };
  return withRequestTimeout(send, {
    timeoutMs: GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/calendar/events"],
    message: API_READ_TIMEOUT_MESSAGE,
    signal,
  });
}

/**
 * Predicate `retry` của TanStack Query: server đã trả lời (`CalendarEventsRequestError`, mọi mã) →
 * không thử lại, vì server đã có hạn chờ Google riêng; quá hạn phía client cũng không; chỉ lỗi mạng mới
 * thử lại, tối đa 1 lần.
 */
export function shouldRetryCalendarEvents(failureCount: number, error: unknown): boolean {
  if (error instanceof CalendarEventsRequestError || isApiTimeoutError(error)) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
