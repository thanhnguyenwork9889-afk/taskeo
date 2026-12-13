import "server-only";

// Phạm vi nạp: như `./drive-provision` — chỉ được nạp từ module server mà route import động ở chế độ
// `configured`. `./client` và `googleapis` KHÔNG được import tĩnh: chỉ `defaultDeps.getDrive` của
// `./drive-provision` nạp chúng (động), sau khi đã thấy scope `drive.file`.
import type { drive_v3 } from "googleapis";

import {
  defaultDriveFolderName,
  toDetachedDriveFolderName,
  toDriveFolderName,
  type DriveFolderKind,
} from "@/shared/utils/drive-folder-name";

import { runWithDeadline } from "./deadline";
import {
  classifyDriveError,
  driveErrorLogFields,
  isDriveFileUnavailable,
  isSilentDriveError,
} from "./drive-errors";
import type { DriveFilesClient } from "./drive-folders";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "./drive-provision";

const LOG_MESSAGE = "[google/drive] Không đồng bộ được thư mục Drive";

export interface DriveFolderLifecycleInput {
  /** Id thư mục Drive đã lưu (`Space.driveFolderId` / `Project.driveFolderId`). */
  folderId: string;
  /** Tên không gian / dự án (chưa chuẩn hoá). */
  name: string;
  kind: DriveFolderKind;
}

type FolderOp = "rename" | "detach";

/**
 * Gọi `files.update` metadata thư mục theo khuôn best-effort của `drive-provision`; không bao giờ ném.
 *
 * 1. Chưa có scope `drive.file` → bỏ qua, không gọi `getDrive` (không nạp `googleapis`).
 * 2. Chạy trong hạn tổng `DRIVE_TOTAL_TIMEOUT_MS`; hết hạn thì huỷ request (signal chuyển tới gaxios).
 * 3. 404 / 403 không phải rate limit (thư mục bị xoá vĩnh viễn hoặc không còn cấp cho app) → im lặng.
 * 4. Chưa kết nối / token bị thu hồi → im lặng.
 * 5. Lỗi khác / quá hạn → log đúng một dòng `{ userId, op, error, status? }` (không id / tên thư mục,
 *    không message / URL / header / token của lỗi).
 */
async function updateFolderBestEffort(
  userId: string,
  folderId: string,
  requestBody: drive_v3.Schema$File,
  op: FolderOp,
  deps: DriveProvisionDeps,
): Promise<void> {
  const outcome = await runWithDeadline(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive: DriveFilesClient = await deps.getDrive(userId);
      signal.throwIfAborted();
      try {
        await drive.files.update({ fileId: folderId, requestBody, fields: "id" }, { signal });
      } catch (error) {
        if (isDriveFileUnavailable(error)) return;
        throw error;
      }
    },
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn đồng bộ thư mục Drive",
  );
  if (outcome.ok) return;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return;
  console.error(LOG_MESSAGE, { userId, op, ...driveErrorLogFields(outcome.error) });
}

/**
 * Đổi tên thư mục Drive của không gian / dự án theo tên mới trong Taskeo, best-effort.
 * Tên được chuẩn hoá bằng `toDriveFolderName` (rỗng → tên mặc định theo `kind`).
 * Thư mục không còn (404) / không còn cấp cho app (403 quyền), chưa kết nối, thiếu scope → bỏ qua
 * im lặng. Lỗi khác / quá hạn → một dòng log an toàn. Không bao giờ ném.
 */
export async function renameDriveFolder(
  userId: string,
  { folderId, name, kind }: DriveFolderLifecycleInput,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<void> {
  await updateFolderBestEffort(
    userId,
    folderId,
    { name: toDriveFolderName(name, defaultDriveFolderName(kind)) },
    "rename",
    deps,
  );
}

/**
 * Tách thư mục Drive khỏi Taskeo khi không gian / dự án bị xoá, best-effort: **giữ** thư mục (không
 * chuyển vào thùng rác, không xoá, không đụng nội dung), đổi tên thành `"<tên> (đã xoá khỏi Taskeo)"`
 * (`toDetachedDriveFolderName`) và gỡ các khoá `taskeoRole` / `taskeoSpaceId` / `taskeoProjectId`
 * trong `appProperties` (Drive v3 xoá khoá được đặt `null`), để app không còn nhận ra nó.
 * Cùng luật lỗi với `renameDriveFolder`. Không bao giờ ném.
 */
export async function detachDriveFolder(
  userId: string,
  { folderId, name, kind }: DriveFolderLifecycleInput,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<void> {
  // Kiểu `Schema$File.appProperties` chỉ cho giá trị chuỗi, nhưng Drive v3 nhận `null` để xoá khoá.
  const appProperties = {
    taskeoRole: null,
    taskeoSpaceId: null,
    taskeoProjectId: null,
  } as unknown as drive_v3.Schema$File["appProperties"];
  await updateFolderBestEffort(
    userId,
    folderId,
    { name: toDetachedDriveFolderName(name, kind), appProperties },
    "detach",
    deps,
  );
}
