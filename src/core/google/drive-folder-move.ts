import "server-only";

// Phạm vi nạp: như `./drive-folder-lifecycle` — `./client` và `googleapis` KHÔNG được import tĩnh,
// chỉ `defaultDeps.getDrive` của `./drive-provision` nạp chúng (động) sau khi đã thấy scope `drive.file`.
import { runWithDeadline } from "./deadline";
import { classifyDriveError, driveErrorLogFields, isDriveFileUnavailable, isSilentDriveError } from "./drive-errors";
import type { DriveFilesClient } from "./drive-folders";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "./drive-provision";
import { DRIVE_FOLDER_MIME, escapeDriveQueryValue } from "./drive-query";

const LOG_MESSAGE = "[google/drive] Không chuyển được file Drive";

/** Số file tối đa chuyển trong một lần (chặn thời gian DELETE; phần dư giữ nguyên, hành vi như trước). */
export const MAX_FILES_PER_MOVE = 200;
/** Số file xin mỗi trang `files.list`. */
const MOVE_LIST_PAGE_SIZE = 100;

export interface DriveFolderMoveInput {
  /** Thư mục nguồn (thư mục của dự án sắp bị tách). */
  fromFolderId: string;
  /** Thư mục đích (thư mục của không gian cha). */
  toFolderId: string;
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
 * Chuyển các file con trực tiếp (không phải thư mục) từ thư mục nguồn sang thư mục đích bằng
 * `files.update addParents/removeParents`, best-effort; không bao giờ ném. Dùng khi xoá dự án để file
 * không bị ẩn cùng thư mục đã tách.
 *
 * 1. Chưa có scope `drive.file` → bỏ qua, không gọi `getDrive`.
 * 2. Chạy trong hạn tổng `DRIVE_TOTAL_TIMEOUT_MS`; hết hạn thì huỷ request (signal chuyển tới gaxios).
 *    Gom đủ id rồi mới chuyển, vì chuyển file làm đổi kết quả phân trang.
 * 3. 404 / 403 không phải rate limit ở một file → bỏ qua file đó, chuyển tiếp các file sau.
 * 4. Chưa kết nối / token bị thu hồi → im lặng.
 * 5. Lỗi khác / quá hạn → log đúng một dòng `{ userId, op, error, status? }` (không id file / thư mục,
 *    không tên, không message / URL / header / token của lỗi).
 */
export async function moveDriveFolderFiles(
  userId: string,
  { fromFolderId, toFolderId }: DriveFolderMoveInput,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<void> {
  const outcome = await runWithDeadline(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      const fileIds = await listChildFileIds(drive, fromFolderId, signal);
      for (const fileId of fileIds) {
        signal.throwIfAborted();
        try {
          await drive.files.update(
            { fileId, addParents: toFolderId, removeParents: fromFolderId, fields: "id" },
            { signal },
          );
        } catch (error) {
          if (isDriveFileUnavailable(error)) continue;
          throw error;
        }
      }
    },
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn chuyển file Drive",
  );
  if (outcome.ok) return;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return;
  console.error(LOG_MESSAGE, { userId, op: "move", ...driveErrorLogFields(outcome.error) });
}
