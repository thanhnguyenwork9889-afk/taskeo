import { connection } from "next/server";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DEFAULT_TIME_ZONE, dayRangeInTimeZone, isSupportedTimeZone } from "@/shared/utils/time-zone";
import type { TodayEventsResponse } from "@/shared/types/types";
import { queryToObject } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// `@/modules/calendar/services/server/calendar-events` được import động: chế độ demo (503) và người chưa đăng nhập
// (401) không khởi tạo Prisma và không nạp code Google phía server.
//
// Không đặt `Cache-Control`: mỗi lần tải thẻ là một `events.list` thật (cache + rate limit là T73).

const CALENDAR_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Calendar";
const CALENDAR_ERROR_MESSAGE = "Không lấy được lịch hôm nay từ Google Calendar, vui lòng thử lại sau";

/** Chỉ đọc `?tz=`; key lạ bị `queryToObject` bỏ qua. */
const TODAY_EVENTS_QUERY_KEYS = ["tz"] as const;

/**
 * `?tz=` → tên múi giờ IANA dùng được. Thiếu, rỗng, rác (`?tz=Mars/Olympus`) hoặc gửi lặp
 * (`?tz=a&tz=b`) → `DEFAULT_TIME_ZONE`, và route vẫn trả 200: một múi giờ sai không đáng làm vỡ
 * thẻ "Lịch làm việc hôm nay", client (`modules/dashboard/services/today-calendar-api.ts`) cũng không xử
 * lý 400. Riêng key gửi lặp: về mặc định chứ không lấy giá trị đầu — client tự mâu thuẫn thì
 * không đoán ý (các route khác trả 400 cho trường hợp này, xem `GET /api/files`).
 */
function timeZoneFromQuery(url: string): string {
  const query = queryToObject(new URL(url).searchParams, TODAY_EVENTS_QUERY_KEYS);
  const value = query.ok ? query.value.tz : undefined;
  return isSupportedTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

/**
 * GET /api/calendar/today?tz=<tên múi giờ IANA>
 * → 200 { data: { events: CalendarEvent[] }, error: null } (lịch `primary`, cửa sổ 00:00 hôm nay
 *   → 00:00 hôm sau theo `tz`; tz thiếu / không dùng được / gửi lặp → `DEFAULT_TIME_ZONE`, vẫn 200)
 * | 401 | 403 error.code = "calendar_not_connected"
 * | 502 Google lỗi / quá hạn | 503. Không bao giờ 400.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const timeZone = timeZoneFromQuery(request.url);
    const { timeMin, timeMax } = dayRangeInTimeZone(new Date(), timeZone);

    const { getTodayCalendarEvents } = await import("@/modules/calendar/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/calendar/today"], request.signal, () =>
      getTodayCalendarEvents(viewer.userId, { timeZone, timeMin, timeMax }),
    );

    switch (result.status) {
      case "ok":
        return ok<TodayEventsResponse>({ events: result.events });
      case "not_connected":
        return failWithCode(403, CALENDAR_NOT_CONNECTED_MESSAGE, CALENDAR_NOT_CONNECTED_CODE);
      case "error":
        return fail(502, CALENDAR_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/calendar/today");
  }
}
