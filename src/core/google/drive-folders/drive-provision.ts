import "server-only";

// Phạm vi nạp: module này chỉ được import từ `@/modules/spaces/services/server/spaces`,
// `@/modules/projects/services/server/projects` và `./drive-files`, mà các module đó chỉ
// được route import động ở chế độ `configured` — chế độ demo không bao giờ nạp nó.
import {
  DEFAULT_PROJECT_FOLDER_NAME,
  DEFAULT_SPACE_FOLDER_NAME,
  toDriveFolderName,
} from "@/shared/utils/google/drive-folder-name";

import { runWithDeadline } from "../deadline";
import { classifyDriveError, driveErrorLogFields, isSilentDriveError } from "../drive-errors";
import { createFolder, ensureRootFolder, type DriveFilesClient } from "./drive-folders";
import { hasGoogleScope } from "../oauth/granted-scopes";
import { GOOGLE_SCOPES } from "../oauth/scopes";

/** Timeout cho mỗi request HTTP tới Drive API. */
export const DRIVE_REQUEST_TIMEOUT_MS = 5_000;

/** Hạn tổng cho cả chuỗi kiểm tra scope → lấy client → tạo thư mục. */
export const DRIVE_TOTAL_TIMEOUT_MS = 10_000;

const LOG_MESSAGE = "[google/drive] Không tạo được thư mục Drive";

export interface DriveProvisionDeps {
  /** User đã cấp scope `drive.file` chưa. */
  hasDriveScope(userId: string): Promise<boolean>;
  /** Client Drive v3 theo user. */
  getDrive(userId: string): Promise<DriveFilesClient>;
  /** Ghi đè `DRIVE_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

/** Client Drive v3 theo user; `timeout` là hạn mỗi request HTTP. */
export async function createDriveClient(userId: string, timeout: number): Promise<DriveFilesClient> {
  const { getGoogleAuth } = await import("../oauth/client");
  const auth = await getGoogleAuth(userId);
  const { google } = await import("googleapis");
  return google.drive({ version: "v3", auth, timeout, retry: false });
}

export const defaultDeps: DriveProvisionDeps = {
  hasDriveScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.drive),
  getDrive: (userId) => createDriveClient(userId, DRIVE_REQUEST_TIMEOUT_MS),
};

/**
 * Chạy `work` trong hạn tổng; không bao giờ ném. Không log message / config / url của lỗi: gaxios mang header
 * Authorization trong đó.
 */
async function runBestEffort(
  work: (signal: AbortSignal) => Promise<void>,
  deps: DriveProvisionDeps,
  logContext: { userId: string; spaceId: string; projectId?: string },
): Promise<void> {
  const outcome = await runWithDeadline(
    work,
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn tạo thư mục Drive",
  );
  if (outcome.ok) return;
  // Đã huỷ vì hết hạn thì `runWithDeadline` luôn báo TimeoutError, kể cả khi lỗi về trước là AbortError.
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return;
  console.error(LOG_MESSAGE, { ...logContext, ...driveErrorLogFields(outcome.error) });
}

/**
 * Tạo thư mục Drive cho không gian (trong thư mục gốc của Zest Desk), best-effort. Trả id thư mục, hoặc
 * `null` khi user chưa có `drive.file`, chưa kết nối, Google lỗi hay quá hạn.
 */
export async function provisionSpaceFolder(
  userId: string,
  space: { id: string; name: string },
  deps: DriveProvisionDeps = defaultDeps,
): Promise<string | null> {
  let folderId: string | null = null;
  await runBestEffort(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      const rootId = await ensureRootFolder(drive, { signal });
      const id = await createFolder(
        drive,
        {
          name: toDriveFolderName(space.name, DEFAULT_SPACE_FOLDER_NAME),
          parentId: rootId,
          appProperties: { taskeoRole: "space", taskeoSpaceId: space.id },
        },
        { signal },
      );
      if (!signal.aborted) folderId = id;
    },
    deps,
    { userId, spaceId: space.id },
  );
  return folderId;
}

/**
 * Tạo thư mục Drive cho dự án bên trong `parentFolderId`, best-effort. Nơi gọi phải lấy `parentFolderId` từ
 * `ensureSpaceFolderId` (ghi có điều kiện rồi đọc lại), để hai request đồng thời vẫn đặt thư mục dự án dưới
 * đúng thư mục mà `Space.driveFolderId` trỏ tới.
 */
export async function provisionProjectFolder(
  userId: string,
  input: { spaceId: string; parentFolderId: string; project: { id: string; name: string } },
  deps: DriveProvisionDeps = defaultDeps,
): Promise<string | null> {
  const { spaceId, parentFolderId, project } = input;
  let folderId: string | null = null;
  await runBestEffort(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      const id = await createFolder(
        drive,
        {
          name: toDriveFolderName(project.name, DEFAULT_PROJECT_FOLDER_NAME),
          parentId: parentFolderId,
          appProperties: { taskeoRole: "project", taskeoProjectId: project.id },
        },
        { signal },
      );
      if (!signal.aborted) folderId = id;
    },
    deps,
    { userId, spaceId, projectId: project.id },
  );
  return folderId;
}
