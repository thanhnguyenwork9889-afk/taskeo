import "server-only";

// Phạm vi nạp: như `./drive-folder-lifecycle` — `./client` và `googleapis` KHÔNG được import tĩnh,
// chỉ `defaultDeps.getDrive` của `./drive-provision` nạp chúng (động) sau khi đã thấy scope `drive.file`.
import { runWithDeadline } from "./deadline";
import { classifyDriveError, driveErrorLogFields, isDriveFileUnavailable, isSilentDriveError } from "./drive-errors";
import type { DriveFilesClient } from "./drive-folders";
import { mapWithConcurrency } from "@/shared/utils/concurrency";
import { defaultDeps, type DriveProvisionDeps } from "./drive-provision";
import { DRIVE_FOLDER_MIME, escapeDriveQueryValue } from "./drive-query";

const LOG_MESSAGE = "[google/drive] Không chuyển được file Drive";

/** Số file tối đa chuyển trong một lần (chặn thời gian DELETE; phần dư giữ nguyên, hành vi như trước). */
export const MAX_FILES_PER_MOVE = 200;
/** Số file xin mỗi trang `files.list`. */
const MOVE_LIST_PAGE_SIZE = 100;

/** Số `files.update` chạy cùng lúc. */
export const MOVE_CONCURRENCY = 5;
/**
 * Đạt số lỗi tạm thời này thì ngắt mạch: không mở thêm việc mới. Chỉ là XẤP XỈ: với `MOVE_CONCURRENCY`
 * request đang bay, `failed` có thể vượt ngưỡng tối đa `MOVE_CONCURRENCY - 1` lần trước khi các request đó xong.
 */
export const MAX_MOVE_FAILURES = 10;
/** Hạn tổng cho một lượt chuyển (mặc định; `deps.totalTimeoutMs` ghi đè). */
export const MOVE_TOTAL_TIMEOUT_MS = 30_000;

const TARGET_FIELDS = "id,mimeType,trashed,ownedByMe,appProperties";

export interface DriveFolderMoveInput {
  /** Thư mục nguồn (thư mục của dự án sắp bị tách). */
  fromFolderId: string;
  /** Thư mục đích (thư mục của không gian cha). */
  toFolderId: string;
  /** Id không gian cha: thư mục đích phải là thư mục không gian do app tạo cho đúng không gian này. */
  spaceId: string;
}

/** `null` = không đọc được thư mục đích (404 / 403 quyền). Còn lại: đúng là thư mục không gian Taskeo của `spaceId`, của người dùng, chưa vào thùng rác. */
async function isManagedSpaceFolder(
  drive: DriveFilesClient,
  toFolderId: string,
  spaceId: string,
  signal: AbortSignal,
): Promise<boolean | null> {
  try {
    const res = await drive.files.get({ fileId: toFolderId, fields: TARGET_FIELDS }, { signal });
    const file = res.data;
    return (
      file.mimeType === DRIVE_FOLDER_MIME &&
      file.trashed !== true &&
      file.ownedByMe === true &&
      file.appProperties?.taskeoRole === "space" &&
      file.appProperties?.taskeoSpaceId === spaceId
    );
  } catch (error) {
    if (isDriveFileUnavailable(error)) return null;
    throw error;
  }
}

/** Id file con (không phải thư mục, chưa vào thùng rác) trực tiếp trong `fromFolderId`, tối đa `MAX_FILES_PER_MOVE`. */
async function listChildFileIds(
  drive: DriveFilesClient,
  fromFolderId: string,
  signal: AbortSignal,
): Promise<string[]> {
  const q = `'${escapeDriveQueryValue(fromFolderId)}' in parents and mimeType != '${escapeDriveQueryValue(DRIVE_FOLDER_MIME)}' and trashed=false`;
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    signal.throwIfAborted();
    const res = await drive.files.list(
      {
        q,
        fields: "nextPageToken, files(id)",
        pageSize: Math.min(MOVE_LIST_PAGE_SIZE, MAX_FILES_PER_MOVE - ids.length),
        ...(pageToken && { pageToken }),
      },
      { signal },
    );
    for (const file of res.data.files ?? []) {
      if (file.id && ids.length < MAX_FILES_PER_MOVE) ids.push(file.id);
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken && ids.length < MAX_FILES_PER_MOVE);
  return ids;
}

/**
 * Trạng thái dùng chung giữa các worker. Sau `runWithDeadline` `work` có thể còn chạy ngầm (request không
 * tôn trọng signal): `closed` được đặt ngay khi lượt kết thúc, mọi worker thấy `closed` thì không ghi state nữa,
 * và log chỉ dùng snapshot chụp ngay sau `runWithDeadline`.
 */
interface MoveState {
  closed: boolean;
  moved: number;
  total: number;
  failed: number;
  firstError: unknown;
  /** Lỗi cần dừng cả lượt (thu hồi / chưa kết nối: im lặng; giải mã lỗi: log). */
  fatal: unknown;
  hasFatal: boolean;
  skippedTarget: boolean;
  /** `files.get` thư mục đích 404 / 403: file con không được chuyển (thư mục đã đổi tên là dấu vết). */
  targetUnavailable: boolean;
  /** `files.get` thư mục đích lỗi khác (5xx, rate limit, ...). */
  targetCheckFailed: boolean;
  targetCheckError: unknown;
}

function moveOneFile(
  drive: DriveFilesClient,
  { fromFolderId, toFolderId }: DriveFolderMoveInput,
  state: MoveState,
  signal: AbortSignal,
) {
  return async (fileId: string): Promise<void> => {
    if (state.closed || state.hasFatal || state.failed >= MAX_MOVE_FAILURES || signal.aborted) return;
    try {
      await drive.files.update({ fileId, addParents: toFolderId, removeParents: fromFolderId, fields: "id" }, { signal });
      if (!state.closed) state.moved += 1;
    } catch (error) {
      if (state.closed || signal.aborted || isDriveFileUnavailable(error)) return;
      const kind = classifyDriveError(error).kind;
      if (isSilentDriveError(kind) || kind === "decrypt_failed") {
        state.hasFatal = true;
        state.fatal = error;
        return;
      }
      if (state.failed === 0) state.firstError = error;
      state.failed += 1;
    }
  };
}

/**
 * Chuyển các file con trực tiếp (không phải thư mục) từ thư mục nguồn sang thư mục đích bằng
 * `files.update addParents/removeParents`, best-effort; không bao giờ ném. Dùng khi xoá dự án để file
 * không bị ẩn cùng thư mục đã tách.
 *
 * 1. Chưa có scope `drive.file` → bỏ qua, không gọi `getDrive`.
 * 2. Chạy trong hạn tổng; hết hạn thì huỷ request (signal chuyển tới gaxios) và dừng lượt.
 * 3. Trước khi list, `files.get` thư mục đích: chỉ chuyển khi là thư mục không gian `spaceId` của
 *    app, của người dùng, chưa vào thùng rác. Không đạt → 0 update, log `skipped`; 404 / 403 → `target_unavailable`
 *    (vẫn detach, thư mục đổi tên là dấu vết); lỗi khác → `target_check_failed`; thu hồi → im lặng.
 * 4. Chuyển song song `MOVE_CONCURRENCY`. 404 / 403 không phải rate limit ở một file → bỏ qua;
 *    lỗi tạm thời → tính `failed`, đi tiếp; đạt `MAX_MOVE_FAILURES` thì ngắt mạch.
 * 5. Thu hồi / chưa kết nối → dừng lượt, im lặng.
 * 6. Chỉ khi có `failed` hoặc lượt dừng sớm → log đúng một dòng
 *    `{ userId, op, moved, total, failed, error, status? }` (không id / tên / message / token).
 */
export async function moveDriveFolderFiles(
  userId: string,
  input: DriveFolderMoveInput,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<void> {
  const state: MoveState = {
    closed: false,
    targetUnavailable: false,
    targetCheckFailed: false,
    targetCheckError: undefined,
    moved: 0,
    total: 0,
    failed: 0,
    firstError: undefined,
    fatal: undefined,
    hasFatal: false,
    skippedTarget: false,
  };
  const outcome = await runWithDeadline(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      let managed: boolean | null;
      try {
        managed = await isManagedSpaceFolder(drive, input.toFolderId, input.spaceId, signal);
      } catch (error) {
        if (signal.aborted) throw error; // quá hạn: để outcome báo TimeoutError
        state.targetCheckFailed = true;
        state.targetCheckError = error;
        return;
      }
      if (managed === null) {
        state.targetUnavailable = true;
        return;
      }
      if (!managed) {
        state.skippedTarget = true;
        return;
      }
      signal.throwIfAborted();
      const fileIds = await listChildFileIds(drive, input.fromFolderId, signal);
      state.total = fileIds.length;
      await mapWithConcurrency(fileIds, MOVE_CONCURRENCY, moveOneFile(drive, input, state, signal), signal);
    },
    deps.totalTimeoutMs ?? MOVE_TOTAL_TIMEOUT_MS,
    "Quá hạn chuyển file Drive",
  );
  // Snapshot bất biến ngay sau lượt: việc chạy ngầm sau deadline không được làm lệch số liệu log.
  state.closed = true;
  const { moved, total, failed, skippedTarget, targetUnavailable, targetCheckFailed, targetCheckError } = state;
  if (skippedTarget) {
    console.error(LOG_MESSAGE, { userId, op: "move", skipped: "target_not_managed" });
    return;
  }
  if (targetUnavailable) {
    console.error(LOG_MESSAGE, { userId, op: "move", skipped: "target_unavailable" });
    return;
  }
  if (targetCheckFailed) {
    if (isSilentDriveError(classifyDriveError(targetCheckError).kind)) return;
    console.error(LOG_MESSAGE, { userId, op: "move", skipped: "target_check_failed", ...driveErrorLogFields(targetCheckError) });
    return;
  }
  const error = outcome.ok ? (state.hasFatal ? state.fatal : state.firstError) : outcome.error;
  const stoppedEarly = !outcome.ok || state.hasFatal || state.failed >= MAX_MOVE_FAILURES;
  if (state.failed === 0 && !stoppedEarly) return;
  if (isSilentDriveError(classifyDriveError(error).kind)) return;
  console.error(LOG_MESSAGE, { userId, op: "move", moved, total, failed, ...driveErrorLogFields(error) });
}
