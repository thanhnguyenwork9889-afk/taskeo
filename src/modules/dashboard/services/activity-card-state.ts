import { startOfLocalDayIso } from "@/shared/utils/dates";
import { completionWindowStart } from "./stats";
import type { Activity, ISODate } from "@/shared/types/types";
import { ActivityCardRequestError } from "./activity-card-api";

// Chọn trạng thái cho thẻ "Hoạt động của tôi" (T022). Thẻ cần **hai** query (công việc + hoạt động)
// nên quy tắc khác `today-calendar-state.ts` ở chỗ gộp hai trạng thái; ba câu thông báo và quy tắc
// `canRetry` thì chép lại từ đó (chép thay vì import chéo), chỉ bỏ nhắc Google vì đây là API của app.

/** Thẻ "Hoạt động của tôi" đang ở trạng thái nào. */
export type ActivityCardViewState = "demo" | "loading" | "error" | "ready";

export interface ActivityQueryState {
  status: "pending" | "error" | "success";
  error: unknown;
  /** Đã có dữ liệu (TanStack giữ `data` cũ khi refetch nền lỗi). */
  hasData: boolean;
}

export interface ActivityCardStateInput {
  isDemo: boolean;
  tasks: ActivityQueryState;
  activities: ActivityQueryState;
}

/**
 * Thứ tự ưu tiên: demo (dữ liệu mẫu) → lỗi khi **chưa đủ** dữ liệu → đang tải → số liệu thật.
 * `hasData` là **AND** của hai query: thiếu một bên thì số liệu sẽ sai (biểu đồ rỗng trông như thật),
 * nên vẫn coi là lỗi. Refetch nền lỗi mà cả hai còn dữ liệu cũ thì giữ nguyên số đang hiện.
 */
export function activityCardViewState(input: ActivityCardStateInput): ActivityCardViewState {
  const { isDemo, tasks, activities } = input;
  if (isDemo) return "demo";
  const hasData = tasks.hasData && activities.hasData;
  if ((tasks.status === "error" || activities.status === "error") && !hasData) return "error";
  if (tasks.status === "pending" || activities.status === "pending") return "loading";
  return "ready";
}

function isSessionExpired(error: unknown): boolean {
  return error instanceof ActivityCardRequestError && error.status === 401;
}

/**
 * Lỗi nào đem ra hiển thị khi cả hai query cùng hỏng: ưu tiên lỗi 401 (câu "hết phiên" luôn thắng,
 * kể cả khi nó nằm ở query thứ hai), rồi tới lỗi của tasks, rồi tới lỗi của activities.
 */
export function pickActivityCardError(tasksError: unknown, activitiesError: unknown): unknown {
  if (isSessionExpired(tasksError)) return tasksError;
  if (isSessionExpired(activitiesError)) return activitiesError;
  return tasksError ?? activitiesError ?? undefined;
}

export interface ActivityCardErrorInfo {
  message: string;
  /** Thử lại có thể giúp (lỗi mạng / 5xx); 4xx thì không. */
  canRetry: boolean;
}

const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.";
const CLIENT_ERROR_MESSAGE = "Yêu cầu không hợp lệ. Hãy tải lại trang.";
const TRANSIENT_MESSAGE = "Có thể máy chủ đang bận hoặc mạng chập chờn. Hãy thử lại sau giây lát.";
const MALFORMED_RESPONSE_MESSAGE = "Dữ liệu trả về không đúng định dạng. Hãy thử lại hoặc tải lại trang.";

/**
 * Câu giải thích cho khối lỗi, xét theo thứ tự: phản hồi **thành công nhưng sai hình dạng**
 * (`ActivityCardRequestError` với `status < 400`, do `fetchList` ném) → 401 hết phiên →
 * 4xx khác dùng thông điệp của API → còn lại (5xx, lỗi mạng, quá hạn chờ, lỗi lạ) là tạm thời.
 * Sai hình dạng vẫn `canRetry: true`: mạng đứt giữa lúc đọc body cũng rơi vào nhánh này
 * (JSON hỏng, status 200) và thử lại thường có ích.
 */
export function activityCardErrorInfo(error: unknown): ActivityCardErrorInfo {
  if (!(error instanceof ActivityCardRequestError)) return { message: TRANSIENT_MESSAGE, canRetry: true };
  if (error.status < 400) return { message: MALFORMED_RESPONSE_MESSAGE, canRetry: true };
  if (error.status === 401) return { message: SESSION_EXPIRED_MESSAGE, canRetry: false };
  if (error.status < 500) return { message: error.message.trim() || CLIENT_ERROR_MESSAGE, canRetry: false };
  return { message: TRANSIENT_MESSAGE, canRetry: true };
}

/**
 * Mốc `from` gửi cho `GET /api/activities`: 0 giờ (giờ máy người dùng) của ngày đầu cửa sổ biểu đồ,
 * dạng ISO có `Z`. Ngày đầu lấy từ `completionWindowStart` của `modules/dashboard/services/stats` để không lệch với biểu đồ.
 */
export function activityWindowFrom(today: ISODate): string {
  return startOfLocalDayIso(completionWindowStart(today));
}

/**
 * Cửa sổ thống kê đã được phủ đủ chưa. Danh sách được tải với `?from=` = đầu cửa sổ
 * (`activityWindowFrom`), nên **mọi** phần tử đã nằm trong cửa sổ, và server lọc `type` ngay trong
 * truy vấn nên "đủ `limit` phần tử" ⇔ "đã chạm trần". Chạm trần (`length >= limit`) → các ngày cũ hơn
 * trong cửa sổ có thể bị cắt → `false`, thẻ cảnh báo. `length < limit` → đủ. `limit <= 0` → `true`
 * (không suy ra được gì).
 *
 * Đúng `limit` phần tử thì vẫn cảnh báo dù có thể cửa sổ chỉ có đúng chừng ấy: dương tính giả được
 * chấp nhận, đổi lại không bao giờ bỏ sót.
 */
export function activityWindowComplete(activities: Activity[], limit: number): boolean {
  return limit <= 0 || activities.length < limit;
}
