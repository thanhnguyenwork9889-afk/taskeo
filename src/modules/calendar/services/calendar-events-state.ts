import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { CalendarEventsRequestError } from "./calendar-events-api";

// Chọn trạng thái cho lưới trang Lịch (T021). Cùng thứ tự ưu tiên và cùng giọng thông báo như
// `modules/dashboard/services/today-calendar-state.ts`; chép lại thay vì import chéo feature (quyết định
// D8), chỉ đổi câu chữ từ "lịch hôm nay" sang "lịch" chung.

/** Lưới lịch đang ở trạng thái nào. */
export type CalendarViewState = "demo" | "connect" | "loading" | "error" | "empty" | "list";

export interface CalendarStateInput {
  isDemo: boolean;
  calendarConnected: boolean;
  status: "pending" | "error" | "success";
  error: unknown;
  /** Đã có dữ liệu (TanStack giữ `data` cũ khi refetch nền lỗi). */
  hasData: boolean;
  /** Số sự kiện trong cửa sổ đang xem. */
  count: number;
}

function isNotConnectedError(error: unknown): boolean {
  return (
    error instanceof CalendarEventsRequestError &&
    error.status === 403 &&
    error.code === CALENDAR_NOT_CONNECTED_CODE
  );
}

/**
 * Thứ tự ưu tiên: demo (dữ liệu mẫu) → chưa cấp quyền Calendar (theo phiên hoặc API báo 403
 * `calendar_not_connected`) → lỗi khi chưa có dữ liệu → đang tải → cửa sổ trống → danh sách.
 * Refetch nền lỗi mà còn dữ liệu cũ thì giữ nguyên lưới / cửa sổ trống.
 */
export function calendarViewState(input: CalendarStateInput): CalendarViewState {
  const { isDemo, calendarConnected, status, error, hasData, count } = input;
  if (isDemo) return "demo";
  if (!calendarConnected) return "connect";
  if (status === "error" && isNotConnectedError(error)) return "connect";
  if (status === "error" && !hasData) return "error";
  if (status === "pending") return "loading";
  return count > 0 ? "list" : "empty";
}

/**
 * Có hiện ghi chú "Lịch quá dày" không (T038): chỉ khi lưới đang vẽ dữ liệu thật (`list` / `empty`,
 * kể cả khi refetch nền lỗi mà còn dữ liệu cũ) **và** phản hồi đó báo `truncated`. Demo, lời mời
 * cấp quyền, khung chờ và khối lỗi không thay lưới bằng dữ liệu nào nên luôn `false`.
 */
export function calendarTruncated(state: CalendarViewState, truncated: boolean | undefined): boolean {
  return (state === "list" || state === "empty") && truncated === true;
}

export interface CalendarErrorInfo {
  message: string;
  /** Thử lại có thể giúp (lỗi mạng / 5xx); 4xx thì không. */
  canRetry: boolean;
}

const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.";
const CLIENT_ERROR_MESSAGE = "Yêu cầu không hợp lệ. Hãy tải lại trang.";
const TRANSIENT_MESSAGE = "Có thể Google đang bận hoặc mạng chập chờn. Hãy thử lại sau giây lát.";

/** Câu giải thích cho khối lỗi: 401 → hết phiên; 4xx khác → thông điệp API; còn lại (gồm quá hạn chờ) → thử lại. */
export function calendarErrorInfo(error: unknown): CalendarErrorInfo {
  const clientError = error instanceof CalendarEventsRequestError && error.status >= 400 && error.status < 500;
  if (!clientError) return { message: TRANSIENT_MESSAGE, canRetry: true };
  if (error.status === 401) return { message: SESSION_EXPIRED_MESSAGE, canRetry: false };
  return { message: error.message.trim() || CLIENT_ERROR_MESSAGE, canRetry: false };
}
