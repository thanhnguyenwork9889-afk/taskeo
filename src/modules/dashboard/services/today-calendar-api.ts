import { isApiTimeoutError, withRequestTimeout } from "@/core/http/api-envelope";
import { API_READ_TIMEOUT_MESSAGE, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isEventColor } from "@/shared/utils/calendar-events";
import type { CalendarDayEvent } from "@/shared/types/types";

// Gọi `GET /api/calendar/today` từ trình duyệt (T020). Không import code server: dạng phản hồi
// `{ data, error }` được kiểm lại ở đây, theo khuôn `modules/docs/services/drive-files-api.ts`.

export const CALENDAR_TODAY_PATH = "/api/calendar/today";
const FALLBACK_MESSAGE = "Không tải được lịch hôm nay";
const MALFORMED_MESSAGE = "Phản hồi lịch hôm nay không hợp lệ";
const MAX_NETWORK_RETRIES = 1;

/** Lỗi khi API trả mã không OK hoặc phản hồi sai hình dạng. */
export class CalendarRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CalendarRequestError";
    this.status = status;
    this.code = code;
  }
}

export interface TodayCalendarParams {
  /** Tên múi giờ IANA của thiết bị; rỗng → không gửi, server dùng mặc định. */
  tz: string;
}

/** URL `GET /api/calendar/today`: `?tz=` đã encode; tz rỗng → đường dẫn trần. */
export function todayCalendarUrl({ tz }: TodayCalendarParams): string {
  const zone = tz.trim();
  if (!zone) return CALENDAR_TODAY_PATH;
  return `${CALENDAR_TODAY_PATH}?${new URLSearchParams({ tz: zone }).toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 5 trường chuỗi bắt buộc, `allDay` nếu có phải boolean, và `color` phải là một màu trong bảng
 * của `shared/utils/calendar-events`: `color` chảy thẳng vào `style` của thẻ nên không nhận chuỗi lạ.
 */
function isCalendarEvent(value: unknown): value is CalendarDayEvent {
  if (!isRecord(value)) return false;
  const texts = [value.id, value.start, value.end, value.title, value.subtitle];
  if (!texts.every((field) => typeof field === "string")) return false;
  if (!isEventColor(value.color)) return false;
  if (value.endsToday !== undefined && typeof value.endsToday !== "boolean") return false;
  return value.allDay === undefined || typeof value.allDay === "boolean";
}

/** `{ data: { events: CalendarDayEvent[] } }` → danh sách sự kiện; sai hình dạng → `null`. */
function eventsFromBody(body: unknown): CalendarDayEvent[] | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const { events } = body.data;
  if (!Array.isArray(events)) return null;
  const items: unknown[] = events;
  return items.every(isCalendarEvent) ? items : null;
}

function errorFromBody(body: unknown, status: number): CalendarRequestError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new CalendarRequestError(message, status, code);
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
 * Tải sự kiện hôm nay qua API. Mã không OK, JSON hỏng hoặc sai hình dạng → `CalendarRequestError`;
 * quá hạn chờ → lỗi `isApiTimeoutError` (xem `withRequestTimeout`).
 */
export async function fetchTodayEvents(params: TodayCalendarParams, signal?: AbortSignal): Promise<CalendarDayEvent[]> {
  const send = async (requestSignal: AbortSignal): Promise<CalendarDayEvent[]> => {
    const response = await fetch(todayCalendarUrl(params), { signal: requestSignal, headers: { Accept: "application/json" } });
    const body = await readBody(response, signal);
    if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
    const events = body.ok ? eventsFromBody(body.value) : null;
    if (!events) throw new CalendarRequestError(MALFORMED_MESSAGE, response.status);
    return events;
  };
  return withRequestTimeout(send, {
    timeoutMs: GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/calendar/today"],
    message: API_READ_TIMEOUT_MESSAGE,
    signal,
  });
}

/**
 * Predicate `retry` của TanStack Query: server đã trả lời (`CalendarRequestError`, mọi mã) → không thử lại,
 * vì server đã có hạn chờ Google riêng; quá hạn phía client cũng không; chỉ lỗi mạng mới thử lại, tối đa 1 lần.
 */
export function shouldRetryTodayCalendar(failureCount: number, error: unknown): boolean {
  if (error instanceof CalendarRequestError || isApiTimeoutError(error)) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
