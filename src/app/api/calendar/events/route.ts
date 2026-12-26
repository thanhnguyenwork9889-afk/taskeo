import { connection } from "next/server";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/dates/calendar-events";
import { DEFAULT_TIME_ZONE, isSupportedTimeZone, rangeInTimeZone } from "@/shared/utils/dates/time-zone";
import type { RangeEventsResponse } from "@/shared/types";
import {
  LIST_CALENDAR_EVENTS_QUERY_KEYS,
  listCalendarEventsQuerySchema,
  queryToObject,
} from "@/shared/schemas";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  duplicateQueryKeyMessage,
  fail,
  failWithCode,
  handleUnexpected,
  ok,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";

// `@/modules/calendar/services/server/calendar-events` được import động: chế độ demo (503), người chưa đăng
// nhập (401) và query sai (400) không khởi tạo Prisma và không nạp code Google phía server.

const CALENDAR_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Calendar";
const CALENDAR_ERROR_MESSAGE = "Không lấy được lịch từ Google Calendar, vui lòng thử lại sau";

/** Key `?tz=`: xử lý riêng, gửi lặp không phải lỗi — xem `timeZoneFromQuery`. */
const TIME_ZONE_QUERY_KEY = "tz";

/**
 * Các key mà gửi lặp là 400 (`from`, `to`): một cửa sổ mâu thuẫn thì không đoán ý client. Lấy từ danh sách
 * dùng chung trừ `tz` để không lệch khi query có thêm key mới.
 */
const RANGE_QUERY_KEYS = LIST_CALENDAR_EVENTS_QUERY_KEYS.filter((key) => key !== TIME_ZONE_QUERY_KEY);

/**
 * `?tz=` → tên múi giờ IANA dùng được. Cũng vì vậy `listCalendarEventsQuerySchema.tz` không được dùng tới:
 * giá trị `tz` không bao giờ đi qua Zod.
 */
function timeZoneFromQuery(params: URLSearchParams): string {
  const query = queryToObject(params, [TIME_ZONE_QUERY_KEY]);
  const value = query.ok ? query.value[TIME_ZONE_QUERY_KEY] : undefined;
  return isSupportedTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

/**
 * GET /api/calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD&tz=<tên múi giờ IANA> → 200 { data: { events:
 * CalendarRangeEvent[], truncated: boolean }, error: null } (lịch `primary`, cửa sổ 00:00 ngày `from` → 00:00
 * ngày sau `to` theo `tz`; `from` / `to` inclusive hai đầu, tối đa 42 ngày).
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const params = new URL(request.url).searchParams;
    const query = queryToObject(params, RANGE_QUERY_KEYS);
    if (!query.ok) return fail(400, duplicateQueryKeyMessage(query.key));

    const parsed = listCalendarEventsQuerySchema.safeParse(query.value);
    if (!parsed.success) return validationError(parsed.error);

    const timeZone = timeZoneFromQuery(params);
    const { timeMin, timeMax } = rangeInTimeZone(parsed.data.from, parsed.data.to, timeZone);

    const { getCalendarEventsInRange } = await import("@/modules/calendar/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/calendar/events"], request.signal, () =>
      getCalendarEventsInRange(viewer.userId, { timeZone, timeMin, timeMax }),
    );

    switch (result.status) {
      case "ok":
        return ok<RangeEventsResponse>({ events: result.events, truncated: result.truncated });
      case "not_connected":
        return failWithCode(403, CALENDAR_NOT_CONNECTED_MESSAGE, CALENDAR_NOT_CONNECTED_CODE);
      case "error":
        return fail(502, CALENDAR_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/calendar/events");
  }
}
