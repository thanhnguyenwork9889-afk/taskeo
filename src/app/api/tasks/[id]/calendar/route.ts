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

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm
// Google lệch với DB).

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
 * PUT /api/tasks/[id]/calendar (không body) — bật đẩy hạn chót lên lịch `primary`: chưa có sự kiện → tạo sự
 * kiện cả ngày, đã có → cập nhật (sự kiện cũ đã mất → tạo lại).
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

/** DELETE /api/tasks/[id]/calendar (không body) — tắt: xoá sự kiện, `calendarEventId = null`. */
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
