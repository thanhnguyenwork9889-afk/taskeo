import { CALENDAR_EVENTS_NOT_CONNECTED_CODE, NO_DUE_DATE_CODE } from "@/shared/constants/task-codes";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  fail,
  failWithCode,
  handleUnexpected,
  isValidRouteId,
  ok,
  unauthorized,
  unavailable,
} from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm Google lệch với DB).
// `@/modules/tasks/services/server/task-calendar` được import động: chế độ demo (503) và người chưa đăng nhập (401) không
// khởi tạo Prisma và không nạp code Google phía server. Hai handler không đọc body.
//
// Không đặt `Cache-Control`: PUT / DELETE không được cache (giống các route ghi khác).

interface TaskCalendarRouteContext {
  params: Promise<{ id: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy công việc";
const NO_DUE_DATE_MESSAGE = "Công việc chưa có hạn chót, hãy đặt hạn chót trước";
const CALENDAR_EVENTS_NOT_CONNECTED_MESSAGE =
  "Bạn chưa cấp quyền ghi Google Calendar, hãy kết nối lại";
const CALENDAR_ERROR_MESSAGE =
  "Có thể Google Calendar đang bận hoặc không phản hồi, vui lòng thử lại sau";

function notFound(): Response {
  return fail(404, NOT_FOUND_MESSAGE);
}

function calendarError(): Response {
  return fail(502, CALENDAR_ERROR_MESSAGE);
}

/**
 * PUT /api/tasks/[id]/calendar (không body) — bật đẩy hạn chót lên lịch `primary`: chưa có sự kiện
 * → tạo sự kiện cả ngày, đã có → cập nhật (sự kiện cũ đã mất → tạo lại).
 * → 200 { data: Task (addToCalendar: true), error: null }
 * | 401 | 403 error.code = "calendar_events_not_connected" (chưa cấp `calendar.events` / token bị
 *   thu hồi) | 404 công việc không có / của người khác / id sai
 * | 409 error.code = "no_due_date" (không gọi Google) | 502 Google lỗi / quá hạn (DB không đổi) | 503.
 */
export async function PUT(_request: Request, { params }: TaskCalendarRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { enableTaskCalendar } = await import("@/modules/tasks/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["PUT /api/tasks/[id]/calendar"], undefined, () =>
      enableTaskCalendar(viewer.userId, id),
    );
    if (result.ok) return ok(result.task);

    switch (result.reason) {
      case "not_found":
        return notFound();
      case "no_due_date":
        return failWithCode(409, NO_DUE_DATE_MESSAGE, NO_DUE_DATE_CODE);
      case "not_connected":
        return failWithCode(403, CALENDAR_EVENTS_NOT_CONNECTED_MESSAGE, CALENDAR_EVENTS_NOT_CONNECTED_CODE);
      case "error":
        return calendarError();
      default: {
        const unhandled: never = result.reason;
        throw new Error(`Unhandled enableTaskCalendar reason: ${String(unhandled)}`);
      }
    }
  } catch (error) {
    return handleUnexpected(error, "PUT /api/tasks/[id]/calendar");
  }
}

/**
 * DELETE /api/tasks/[id]/calendar (không body) — tắt: xoá sự kiện, `calendarEventId = null`.
 * Sự kiện đã mất phía Google hoặc token bị thu hồi / mất scope vẫn 200 (sự kiện có thể còn trên
 * Google, server log một dòng).
 * → 200 { data: Task (addToCalendar: false), error: null }
 * | 401 | 404 công việc không có / của người khác / id sai | 502 Google lỗi / quá hạn (DB không đổi)
 * | 503.
 */
export async function DELETE(_request: Request, { params }: TaskCalendarRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { disableTaskCalendar } = await import("@/modules/tasks/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["DELETE /api/tasks/[id]/calendar"], undefined, () =>
      disableTaskCalendar(viewer.userId, id),
    );
    if (result.ok) return ok(result.task);

    switch (result.reason) {
      case "not_found":
        return notFound();
      case "error":
        return calendarError();
      default: {
        const unhandled: never = result.reason;
        throw new Error(`Unhandled disableTaskCalendar reason: ${String(unhandled)}`);
      }
    }
  } catch (error) {
    return handleUnexpected(error, "DELETE /api/tasks/[id]/calendar");
  }
}
