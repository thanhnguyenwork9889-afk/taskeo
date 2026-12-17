import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { CalendarRequestError } from "./today-calendar-api";

// Chọn trạng thái cho thẻ "Lịch làm việc hôm nay" (T020). Cùng thứ tự ưu tiên và cùng các câu
// thông báo như `modules/docs/services/drive-files-state.ts`; chép lại thay vì import chéo feature.

/** Thẻ lịch hôm nay đang ở trạng thái nào. */
export type TodayCalendarViewState = "demo" | "connect" | "loading" | "error" | "empty" | "list";

export interface TodayCalendarStateInput {
  isDemo: boolean;
  calendarConnected: boolean;
  status: "pending" | "error" | "success";
  error: unknown;
  /** Đã có dữ liệu (TanStack giữ `data` cũ khi refetch nền lỗi). */
  hasData: boolean;
  count: number;
}

function isNotConnectedError(error: unknown): boolean {
  return error instanceof CalendarRequestError && error.status === 403 && error.code === CALENDAR_NOT_CONNECTED_CODE;
}

/**
 * Thứ tự ưu tiên: demo (dữ liệu mẫu) → chưa cấp quyền Calendar (theo phiên hoặc API báo 403
 * `calendar_not_connected`) → lỗi khi chưa có dữ liệu → đang tải → lịch trống → danh sách.
 * Refetch nền lỗi mà còn dữ liệu cũ thì giữ nguyên danh sách / lịch trống.
 */
export function todayCalendarViewState(input: TodayCalendarStateInput): TodayCalendarViewState {
  const { isDemo, calendarConnected, status, error, hasData, count } = input;
  if (isDemo) return "demo";
  if (!calendarConnected) return "connect";
  if (status === "error" && isNotConnectedError(error)) return "connect";
  if (status === "error" && !hasData) return "error";
  if (status === "pending") return "loading";
  return count > 0 ? "list" : "empty";
}

export interface TodayCalendarErrorInfo {
  message: string;
  /** Thử lại có thể giúp (lỗi mạng / 5xx); 4xx thì không. */
  canRetry: boolean;
}

const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.";
const CLIENT_ERROR_MESSAGE = "Yêu cầu không hợp lệ. Hãy tải lại trang.";
const TRANSIENT_MESSAGE = "Có thể Google đang bận hoặc mạng chập chờn. Hãy thử lại sau giây lát.";

/** Câu giải thích cho khối lỗi: 401 → hết phiên; 4xx khác → thông điệp API; còn lại (gồm quá hạn chờ) → thử lại. */
export function todayCalendarErrorInfo(error: unknown): TodayCalendarErrorInfo {
  const clientError = error instanceof CalendarRequestError && error.status >= 400 && error.status < 500;
  if (!clientError) return { message: TRANSIENT_MESSAGE, canRetry: true };
  if (error.status === 401) return { message: SESSION_EXPIRED_MESSAGE, canRetry: false };
  return { message: error.message.trim() || CLIENT_ERROR_MESSAGE, canRetry: false };
}
