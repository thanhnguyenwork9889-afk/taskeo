import { ApiEnvelopeError, isApiTimeoutError } from "@/core/http/api-envelope";
import { PickerLoadError } from "@/modules/docs";

import {
  ALREADY_ATTACHED_CODE,
  INVALID_TARGET_CODE,
  PICKER_NOT_CONFIGURED_CODE,
  driveTargetId,
} from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK, TOO_MANY_FILES_CODE } from "./task-files";
import type { DriveFileItem } from "@/shared/types/types";

// Logic thuần cho phần "Tài liệu liên kết" trong drawer công việc ở chế độ configured (T033 · P5).
// Tách khỏi component để test ở project `node`; phần nối dây test ở tầng jsdom.

/** Ô danh sách file đã gắn đang ở trạng thái nào. */
export type TaskFilesListState = "loading" | "error" | "empty" | "list";

export interface TaskFilesListInput {
  status: "pending" | "error" | "success";
  /** Đã có dữ liệu (TanStack giữ `data` cũ khi refetch nền lỗi). */
  hasData: boolean;
  count: number;
}

/**
 * Thứ tự: lỗi khi chưa có dữ liệu → đang tải → rỗng → danh sách. Refetch nền lỗi mà còn dữ liệu cũ thì
 * giữ nguyên danh sách / rỗng. Không có nhánh "chưa kết nối Drive": GET chỉ đọc DB.
 */
export function taskFilesListState({ status, hasData, count }: TaskFilesListInput): TaskFilesListState {
  if (status === "error" && !hasData) return "error";
  if (status === "pending") return "loading";
  return count > 0 ? "list" : "empty";
}

/**
 * Phần gắn file:
 * - `connect`: chưa kết nối Google Drive → lời mời kết nối thay cho ô chọn và nút Picker (danh sách đã gắn
 *   và nút bỏ gắn vẫn chạy).
 * - `busy`: đang gửi gắn / bỏ gắn → khoá ô chọn và nút Picker.
 * - `no_space`: công việc không thuộc không gian nào → **vẫn** mở được Picker, nhưng không có ô danh sách
 *   file của không gian (không gọi `GET /api/files`).
 * - `ready`: có cả ô danh sách và nút Picker.
 */
export type TaskFileAttachState = "connect" | "no_space" | "busy" | "ready";

export interface TaskFileAttachInput {
  /** `ViewerInfo.driveConnected`. */
  driveConnected: boolean;
  /** `Task.spaceId`. */
  spaceId: string | null;
  /** Đang gửi POST / DELETE, hoặc Picker đang chạy (`TaskFilesSection` gộp thành `busy`). */
  pending: boolean;
}

/**
 * Thứ tự ưu tiên: chưa kết nối → đang gửi → không có không gian → sẵn sàng. `busy` đứng trước `no_space`
 * vì Picker (dùng được cả khi không có không gian) cũng phải bị khoá khi đang gửi. Có hiện ô danh sách hay
 * không thì hỏi `canListSpaceDriveFiles`, không suy từ trạng thái này.
 */
export function taskFileAttachState({ driveConnected, spaceId, pending }: TaskFileAttachInput): TaskFileAttachState {
  if (!driveConnected) return "connect";
  if (pending) return "busy";
  return spaceId === null ? "no_space" : "ready";
}

/** Nút "Chọn từ Google Drive" bấm được không (`ready` hoặc `no_space`). */
export function canPickTaskFile(state: TaskFileAttachState): boolean {
  return state === "ready" || state === "no_space";
}

/**
 * Có tải / hiện ô danh sách file Drive của không gian không (dùng cho `enabled` của `useDriveFiles`).
 * Không phụ thuộc `pending`: đang gửi thì ô vẫn hiện, chỉ bị khoá.
 */
export function canListSpaceDriveFiles({ driveConnected, spaceId }: Pick<TaskFileAttachInput, "driveConnected" | "spaceId">): boolean {
  return driveConnected && spaceId !== null;
}

/**
 * File Drive của không gian chưa gắn vào công việc, giữ thứ tự. So bằng `driveTargetId` (lối tắt → id file
 * đích); không suy được id đích → vẫn liệt kê, server trả 409 nếu đã gắn. Lối tắt có file gốc đã bị xoá
 * (`targetMissing`) bị bỏ: server sẽ từ chối với `invalid_target`. Không sửa input.
 */
export function linkableDriveFiles(driveFiles: readonly DriveFileItem[], attachedIds: Iterable<string>): DriveFileItem[] {
  const attached = new Set(attachedIds);
  return driveFiles.filter((file) => {
    if (file.targetMissing === true) return false;
    const targetId = driveTargetId(file);
    return targetId === null || !attached.has(targetId);
  });
}

/**
 * Id file đích đã mất (thùng rác / bị xoá) suy từ danh sách file Drive của không gian: lối tắt mang
 * `targetMissing` thì `driveTargetId` của nó là file đích (T083). Không gọi thêm Google, nên chỉ phát hiện
 * được file đã gắn mà không gian còn giữ lối tắt tới nó trong danh sách vừa tải. Không sửa input.
 */
export function missingTargetIds(driveFiles: readonly DriveFileItem[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const file of driveFiles) {
    if (file.targetMissing !== true) continue;
    const targetId = driveTargetId(file);
    if (targetId !== null) ids.add(targetId);
  }
  return ids;
}

export type TaskFileOp = "load" | "attach" | "detach";

export interface TaskFileErrorContext {
  op: TaskFileOp;
  /** Tên file đang gắn, để câu "đã được gắn" nhắc đúng file. */
  fileName?: string;
}

const RECHECK_HINT = "hãy xem lại danh sách tài liệu liên kết trước khi thử lại";

const MESSAGES = {
  alreadyAttachedUnnamed: "File này đã được gắn vào công việc này.",
  tooManyFiles: `Công việc này đã có tối đa ${MAX_FILES_PER_TASK} file. Hãy bỏ gắn bớt rồi thử lại.`,
  notConnected: "Taskeo chưa có quyền với Google Drive. Hãy kết nối lại Google Drive rồi thử lại.",
  taskNotFound: "Công việc này không còn tồn tại. Hãy đóng và tải lại trang.",
  invalidTarget:
    "Taskeo không mở được file này. Chỉ gắn được file Google Docs, Sheets hoặc Slides còn trong Drive (không nằm trong thùng rác).",
  detachNotFound: "File này đã được bỏ gắn hoặc không còn trong công việc. Danh sách sẽ được làm mới.",
  drive: `Google Drive đang lỗi hoặc phản hồi chậm. File có thể đã được gắn — ${RECHECK_HINT}.`,
  timeout: `Gắn file quá lâu. File có thể đã được gắn — ${RECHECK_HINT}.`,
  detachTimeout: "Bỏ gắn file quá lâu. File có thể đã được bỏ gắn — danh sách đang được tải lại.",
  loadTimeout: "Tải tài liệu liên kết quá lâu. Thử lại sau giây lát.",
  unavailable: "Máy chủ chưa sẵn sàng. Thử lại sau giây lát.",
  openFailed: "Không mở được Google Drive vì phản hồi quá lâu hoặc đang lỗi. Chưa có file nào được gắn — hãy thử lại.",
  pickerNotConfigured: "Google Picker chưa được cấu hình trên máy chủ. Hãy báo quản trị viên đặt khoá API và app ID.",
  scriptLoadFailed:
    "Không tải được Google Picker. Kiểm tra kết nối mạng hoặc tắt trình chặn quảng cáo cho trang này rồi thử lại.",
  attachedUnreadable:
    "File đã được gắn nhưng Taskeo không đọc được phản hồi của máy chủ. Danh sách tài liệu đang được tải lại.",
  unauthorized: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  rateLimited: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây.",
} as const;

const GENERIC_MESSAGES: Record<TaskFileOp, string> = {
  load: "Không tải được tài liệu liên kết. Kiểm tra kết nối mạng rồi thử lại.",
  attach: "Không gắn được file. Kiểm tra kết nối mạng rồi thử lại.",
  detach: "Không bỏ gắn được file. Kiểm tra kết nối mạng rồi thử lại.",
};

/** Câu khi quá hạn chờ phía client, theo thao tác. */
const TIMEOUT_MESSAGES: Record<TaskFileOp, string> = {
  load: MESSAGES.loadTimeout,
  attach: MESSAGES.timeout,
  detach: MESSAGES.detachTimeout,
};

function alreadyAttachedMessage(fileName: string | undefined): string {
  const name = fileName?.trim();
  return name ? `“${name}” đã được gắn vào công việc này.` : MESSAGES.alreadyAttachedUnnamed;
}

function conflictMessage(code: string | undefined, fileName: string | undefined): string | null {
  if (code === ALREADY_ATTACHED_CODE) return alreadyAttachedMessage(fileName);
  if (code === TOO_MANY_FILES_CODE) return MESSAGES.tooManyFiles;
  return null;
}

function notFoundMessage(code: string | undefined, op: TaskFileOp): string {
  if (op === "detach") return MESSAGES.detachNotFound;
  return code === INVALID_TARGET_CODE ? MESSAGES.invalidTarget : MESSAGES.taskNotFound;
}

/**
 * Câu theo status / code; `null` → câu chung của thao tác. 502 chỉ có nghĩa khi gắn. Quá hạn chờ phía client
 * có câu riêng cho từng thao tác: tải danh sách (thử lại sau), gắn (có thể đã gắn), bỏ gắn (có thể đã bỏ
 * gắn). Status 0 không có code quá hạn (lỗi mạng) → câu chung.
 */
function requestErrorMessage(error: ApiEnvelopeError, { op, fileName }: TaskFileErrorContext): string | null {
  const { status, code } = error;
  // 2xx nhưng sai hình dạng (`requestJson` ném): với POST thì file đã được gắn, đừng báo "không gắn được".
  if (status >= 200 && status < 400) return op === "attach" ? MESSAGES.attachedUnreadable : null;
  if (status === 409) return conflictMessage(code, fileName);
  if (status === 404) return notFoundMessage(code, op);
  if (status === 403) return MESSAGES.notConnected;
  if (status === 401) return MESSAGES.unauthorized;
  if (status === 429) return MESSAGES.rateLimited;
  if (status === 503) return code === PICKER_NOT_CONFIGURED_CODE ? MESSAGES.pickerNotConfigured : MESSAGES.unavailable;
  if (isApiTimeoutError(error)) return TIMEOUT_MESSAGES[op];
  return op === "attach" && status === 502 ? MESSAGES.drive : null;
}

/**
 * Câu tiếng Việt cho lỗi khi tải / gắn / bỏ gắn file của công việc (và khi nạp Picker / lấy token).
 * Không bao giờ lộ message kỹ thuật, số mã HTTP hay mã lỗi.
 */
export function taskFileErrorMessage(error: unknown, context: TaskFileErrorContext): string {
  if (error instanceof PickerLoadError) return MESSAGES.scriptLoadFailed;
  const message = error instanceof ApiEnvelopeError ? requestErrorMessage(error, context) : null;
  return message ?? GENERIC_MESSAGES[context.op];
}

/**
 * Lỗi mở Picker (lấy token / nạp script), trước khi gửi gắn: quá hạn hay 502 thì chắc chắn chưa gắn gì; lỗi
 * khác dùng câu của thao tác gắn.
 */
export function taskFileOpenErrorMessage(error: unknown): string {
  const failed = isApiTimeoutError(error) || (error instanceof ApiEnvelopeError && error.status === 502);
  return failed ? MESSAGES.openFailed : taskFileErrorMessage(error, { op: "attach" });
}
