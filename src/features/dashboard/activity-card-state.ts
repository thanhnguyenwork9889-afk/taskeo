import { toISODate } from "@/domain/dates";
import type { Activity, ISODate } from "@/domain/types";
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
 * 4xx khác dùng thông điệp của API → còn lại (5xx, lỗi mạng, lỗi lạ) là tạm thời.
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

/** Ngày địa phương nhỏ nhất trong danh sách; bỏ qua `createdAt` không parse được. `null` nếu bỏ hết. */
function oldestActivityDate(activities: Activity[]): ISODate | null {
  let oldest: ISODate | null = null;
  for (const activity of activities) {
    const date = new Date(activity.createdAt);
    if (Number.isNaN(date.getTime())) continue;
    const iso = toISODate(date);
    if (oldest === null || iso < oldest) oldest = iso;
  }
  return oldest;
}

/**
 * Cửa sổ thống kê đã được phủ đủ chưa. `false` **chỉ khi** danh sách đã chạm trần `limit` *và* bản ghi
 * cũ nhất vẫn muộn hơn `windowStart` — khi đó các ngày đầu cửa sổ có thể bị đếm thiếu, nên thẻ cần
 * cảnh báo. Không giả định danh sách đã sắp xếp: lấy **ngày nhỏ nhất** trong danh sách, không lấy
 * phần tử cuối. Danh sách rỗng, `limit <= 0` hoặc mọi `createdAt` đều hỏng → `true` (không suy ra được gì).
 *
 * Hạn chế đã biết: `length < limit` có thể bỏ sót cảnh báo, vì server loại bản ghi `type` lạ **sau**
 * `take: limit` (`server/activities.ts`) nên một lượt đã chạm trần vẫn có thể trả về ít hơn `limit`
 * phần tử. Muốn chắc chắn phải để server báo (`?from=` hoặc cờ `hasMore`) — ngoài phạm vi T022.
 */
export function activityWindowComplete(activities: Activity[], limit: number, windowStart: ISODate): boolean {
  if (limit <= 0 || activities.length < limit || activities.length === 0) return true;
  const oldest = oldestActivityDate(activities);
  if (oldest === null) return true;
  return oldest <= windowStart;
}
