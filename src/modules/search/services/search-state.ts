import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { normalizeSearchText, SEARCH_GROUP_ORDER, type SearchGroupId } from "@/shared/utils/search";
import { ApiEnvelopeError, isApiTimeoutError } from "@/core/http/api-envelope";
import { API_READ_TIMEOUT_MESSAGE } from "@/shared/constants/timeouts";

// Chọn trạng thái cho hộp thoại tìm kiếm Ctrl+K (T023). Toàn bộ là hàm thuần: không React, không
// I/O, không đọc đồng hồ — hook P8 chỉ việc gom `useQuery` lại rồi hỏi mấy hàm dưới đây.
//
// **Khác có chủ ý với `modules/dashboard/services/activity-card-state.ts` (T022).** Thẻ "Hoạt động của tôi"
// gộp hai query bằng luật **AND**: thiếu một bên thì số liệu / biểu đồ sai, nên một query hỏng là
// cả thẻ vào trạng thái lỗi. Hộp thoại tìm kiếm thì có **bốn nguồn độc lập** (công việc, dự án,
// không gian, tài liệu) và mỗi nhóm hiện riêng một khối; áp luật AND ở đây sẽ để `/api/projects`
// lỗi xoá sạch cả hộp thoại dù ba nhóm kia vẫn tìm được. Vì vậy quyết định D5 của kế hoạch: lỗi
// một phần vẫn là `results`, nhóm hỏng tự hiện dòng lỗi của nó, và chỉ khi **mọi** query đang bật
// đều lỗi mà không còn dữ liệu nào thì cả hộp thoại mới vào `error`.
//
// Ba câu thông báo và quy tắc `canRetry` của `searchErrorInfo` thì chép theo
// `drive-files-state.ts` / `activity-card-state.ts` (chép thay vì import chéo giữa các module), chỉ đổi lớp lỗi sang `ApiEnvelopeError`.

/** Hộp thoại tìm kiếm đang ở trạng thái nào. */
export type SearchDialogState = "idle" | "loading" | "error" | "empty" | "results";

export interface SearchQueryState {
  /** Query này có đang bật không (cổng `searchQueryGates`); tắt → không tính vào trạng thái. */
  enabled: boolean;
  status: "pending" | "error" | "success";
  error: unknown;
  /** Đã có dữ liệu (TanStack giữ `data` cũ khi refetch nền lỗi). */
  hasData: boolean;
  /** Đang gọi API (kể cả refetch nền khi đã có `data`); vắng = `false`. */
  fetching?: boolean;
}

/** Một trạng thái query cho mỗi nhóm kết quả; chế độ demo thì cả bốn đều `enabled: false`. */
export type SearchQueryStates = Record<SearchGroupId, SearchQueryState>;

export interface SearchDialogStateInput {
  /** Từ khoá người dùng đang gõ (chưa chuẩn hoá). */
  query: string;
  queries: SearchQueryStates;
  /** Số kết quả đang hiện (sau khi lọc + cắt trần). */
  resultCount: number;
}

/** Các query đang bật, theo thứ tự nhóm. */
function activeQueries(queries: SearchQueryStates): SearchQueryState[] {
  return SEARCH_GROUP_ORDER.map((group) => queries[group]).filter((query) => query?.enabled === true);
}

/**
 * Thứ tự ưu tiên: chưa gõ gì → mọi nguồn bật đều lỗi và không còn dữ liệu → có kết quả để hiện →
 * còn query đang tải (lần đầu `pending` hoặc refetch nền `fetching`) → không có kết quả.
 *
 * `idle` thắng **tất cả**: chưa gõ gì thì không hiện khung chờ dù bốn query đang nạp nền.
 * `hasData` là **OR** (không phải AND như thẻ Hoạt động, xem ghi chú đầu file): một nguồn còn dữ
 * liệu là hộp thoại vẫn dùng được. Còn query đang tải mà chưa khớp gì thì nói "đang tải" chứ không
 * nói "không có kết quả" sớm — nguồn chưa về vẫn có thể khớp. Refetch nền (T129) cũng tính là đang tải: dữ liệu mới về có thể khớp.
 */
export function searchDialogState(input: SearchDialogStateInput): SearchDialogState {
  const { query, queries, resultCount } = input;
  if (!normalizeSearchText(query)) return "idle";
  const active = activeQueries(queries);
  const hasData = active.some((item) => item.hasData);
  const allErrored = active.length > 0 && active.every((item) => item.status === "error");
  if (allErrored && !hasData) return "error";
  if (resultCount > 0) return "results";
  if (active.some((item) => item.status === "pending" || item.fetching === true)) return "loading";
  return "empty";
}

/** Nhóm "Tài liệu" đang ở trạng thái nào. */
export type SearchDocsGroupState = "connect" | "loading" | "error" | "ready";

export interface SearchDocsGroupInput {
  isDemo: boolean;
  driveConnected: boolean;
  status: "pending" | "error" | "success";
  error: unknown;
}

function isNotConnectedError(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE;
}

/**
 * Thứ tự ưu tiên: demo (file mẫu trong store, không gọi API) → chưa kết nối Drive (theo phiên hoặc
 * API báo 403 `drive_not_connected` giữa phiên) → lỗi → đang tải → sẵn sàng.
 *
 * 403 `drive_not_connected` là **lời mời kết nối**, không phải lỗi — đúng tiền lệ
 * `driveFilesViewState` của `/docs`. Chưa kết nối thì nhóm này không bao giờ ra `error`, để ba nhóm
 * còn lại vẫn tìm bình thường.
 */
export function searchDocsGroupState(input: SearchDocsGroupInput): SearchDocsGroupState {
  const { isDemo, driveConnected, status, error } = input;
  if (isDemo) return "ready";
  if (!driveConnected) return "connect";
  if (status === "error" && isNotConnectedError(error)) return "connect";
  if (status === "error") return "error";
  if (status === "pending") return "loading";
  return "ready";
}

/** Lỗi thật sự cần hiển thị: query phải đang bật, đang lỗi, và lỗi không phải lời mời kết nối Drive. */
function displayableError(query: SearchQueryState | undefined): unknown {
  if (query?.enabled !== true || query.status !== "error") return undefined;
  if (query.error === null || query.error === undefined) return undefined;
  return isNotConnectedError(query.error) ? undefined : query.error;
}

function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 401;
}

/**
 * Lỗi nào đem ra khối lỗi chung khi nhiều query cùng hỏng: ưu tiên 401 (câu "hết phiên" luôn
 * thắng, kể cả khi 401 nằm ở query thứ ba), rồi tới lỗi đầu tiên theo `SEARCH_GROUP_ORDER`.
 * Không có lỗi nào đáng hiện → `undefined`.
 */
export function pickSearchError(queries: SearchQueryStates): unknown {
  const errors = SEARCH_GROUP_ORDER.map((group) => displayableError(queries[group])).filter(
    (error) => error !== undefined,
  );
  return errors.find(isSessionExpired) ?? errors[0];
}

export interface SearchErrorInfo {
  message: string;
  /** Thử lại có thể giúp (lỗi mạng / 5xx); 4xx thì không. */
  canRetry: boolean;
}

const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.";
const CLIENT_ERROR_MESSAGE = "Yêu cầu không hợp lệ. Hãy tải lại trang.";
const TRANSIENT_MESSAGE = "Có thể máy chủ đang bận hoặc mạng chập chờn. Hãy thử lại sau giây lát.";
const TIMEOUT_MESSAGE = `${API_READ_TIMEOUT_MESSAGE}. Hãy thử lại sau giây lát.`;
const MALFORMED_RESPONSE_MESSAGE = "Dữ liệu trả về không đúng định dạng. Hãy thử lại hoặc tải lại trang.";

/**
 * Câu giải thích cho khối lỗi, xét theo thứ tự: quá hạn chờ (`status` 0, nên phải xét trước nhánh
 * sai hình dạng) → lỗi lạ / lỗi mạng → phản hồi **2xx nhưng sai hình
 * dạng** (`status < 400`, do `requestJson` ném) → 401 hết phiên → 4xx khác dùng thông điệp của API
 * (rỗng thì câu mặc định) → còn lại (5xx) là tạm thời.
 *
 * Sai hình dạng vẫn `canRetry: true`: mạng đứt giữa lúc đọc body cũng rơi vào nhánh này (JSON hỏng,
 * status 200) và thử lại thường có ích.
 */
export function searchErrorInfo(error: unknown): SearchErrorInfo {
  if (isApiTimeoutError(error)) return { message: TIMEOUT_MESSAGE, canRetry: true };
  if (!(error instanceof ApiEnvelopeError)) return { message: TRANSIENT_MESSAGE, canRetry: true };
  if (error.status < 400) return { message: MALFORMED_RESPONSE_MESSAGE, canRetry: true };
  if (error.status === 401) return { message: SESSION_EXPIRED_MESSAGE, canRetry: false };
  if (error.status < 500) return { message: error.message.trim() || CLIENT_ERROR_MESSAGE, canRetry: false };
  return { message: TRANSIENT_MESSAGE, canRetry: true };
}

/**
 * Chỉ số bắt đầu đã kẹp về vùng hợp lệ. Danh sách vừa ngắn lại (người dùng gõ thêm ký tự) nên
 * `index` có thể vượt `count`; `index < 0` nghĩa là chưa chọn gì, khi đó bấm ↓ phải ra phần tử đầu
 * và bấm ↑ phải ra phần tử cuối.
 */
function clampIndex(index: number, count: number, delta: number): number {
  if (!Number.isInteger(index) || index < 0) return delta >= 0 ? -1 : 0;
  return Math.min(index, count - 1);
}

/**
 * Chỉ số được chọn sau khi bấm ↑ / ↓, **cuộn vòng** hai đầu: ở cuối bấm ↓ về `0`, ở đầu bấm ↑ về
 * `count - 1`. Không có kết quả nào (`count <= 0`, hoặc `count` không phải số nguyên) → `-1`
 * (không chọn gì). Luôn trả về một chỉ số hợp lệ, không bao giờ ném.
 */
export function moveSelection(index: number, count: number, delta: number): number {
  if (!Number.isInteger(count) || count <= 0) return -1;
  const step = Number.isInteger(delta) ? delta : 0;
  const base = clampIndex(index, count, step);
  return (((base + step) % count) + count) % count;
}
