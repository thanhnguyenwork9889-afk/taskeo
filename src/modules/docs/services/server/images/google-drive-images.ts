import "server-only";

// Phạm vi nạp như `drive-provision.ts`: `googleapis` chỉ được import động sau khi đã thấy scope `drive.file`.
import { Readable } from "node:stream";
import type { drive_v3 } from "googleapis";
import { runWithDeadline } from "@/core/google/deadline";
import {
  classifyDriveError,
  driveErrorLogFields,
  isDriveFileUnavailable,
  isRequestAbortedError,
  isSilentDriveError,
} from "@/core/google/drive-errors";
import { ensureRootFolder, type DriveFilesClient } from "@/core/google/drive-folders/drive-folders";
import { createDriveClient, defaultDeps, type DriveProvisionDeps } from "@/core/google/drive-folders/drive-provision";
import {
  DESCRIPTION_IMAGE_MAX_BYTES,
  detectImageType,
  type DescriptionImageType,
} from "@/shared/utils/google/description-images";

/** Dấu trên file: route đọc ảnh chỉ trả file có dấu này, không thành cửa đọc mọi file Drive của app. */
const IMAGE_ROLE = "description-image";
const IMAGE_TRANSFER_TIMEOUT_MS = 20_000;
const IMAGE_META_FIELDS = "size,trashed,appProperties";

type DownloadOptions = { signal?: AbortSignal; responseType: "arraybuffer" };

/** `files.get` với `alt: "media"` trả nội dung file thay vì metadata. */
interface DriveMediaReader {
  get(params: drive_v3.Params$Resource$Files$Get, options: DownloadOptions): Promise<{ data: ArrayBuffer }>;
}

const defaultImageDeps: DriveProvisionDeps = {
  hasDriveScope: defaultDeps.hasDriveScope,
  getDrive: (userId) => createDriveClient(userId, IMAGE_TRANSFER_TIMEOUT_MS),
};

type DriveImageFailure = { status: "not_connected" } | { status: "error" };

async function withDrive<T>(
  userId: string,
  deps: DriveProvisionDeps,
  label: string,
  work: (drive: DriveFilesClient, signal: AbortSignal) => Promise<T>,
): Promise<{ status: "ok"; value: T } | DriveImageFailure> {
  const outcome = await runWithDeadline(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return null;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      signal.throwIfAborted();
      return { value: await work(drive, signal) };
    },
    deps.totalTimeoutMs ?? IMAGE_TRANSFER_TIMEOUT_MS,
    `Quá hạn: ${label}`,
  );
  if (outcome.ok) return outcome.value ? { status: "ok", value: outcome.value.value } : { status: "not_connected" };
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  if (!isRequestAbortedError(outcome.error)) {
    console.error(`[google/drive] Không ${label}`, { userId, ...driveErrorLogFields(outcome.error) });
  }
  return { status: "error" };
}

export interface DriveImageInput {
  name: string;
  type: DescriptionImageType;
  bytes: Uint8Array;
  /** `null`: thư mục gốc của Zest Desk. */
  parentId: string | null;
}

/** Tải ảnh lên Drive, trả id file. */
export async function createDriveImage(
  userId: string,
  { name, type, bytes, parentId }: DriveImageInput,
  deps: DriveProvisionDeps = defaultImageDeps,
): Promise<{ status: "ok"; value: string } | DriveImageFailure> {
  return withDrive(userId, deps, "tải được ảnh lên Drive", async (drive, signal) => {
    const parent = parentId ?? (await ensureRootFolder(drive, { signal }));
    const res = await drive.files.create(
      {
        requestBody: { name, mimeType: type, parents: [parent], appProperties: { taskeoRole: IMAGE_ROLE } },
        media: { mimeType: type, body: Readable.from([Buffer.from(bytes)]) },
        fields: "id",
      },
      { signal },
    );
    if (!res.data.id) throw new Error("Drive không trả id ảnh vừa tải lên");
    return res.data.id;
  });
}

export interface DescriptionImage {
  type: DescriptionImageType;
  bytes: Uint8Array<ArrayBuffer>;
}

/**
 * Đọc ảnh do app tải lên; `value: null` khi file mất, ở thùng rác, không có dấu, quá lớn hoặc không còn là ảnh.
 * Đọc trọn (tối đa 4 MB) thay vì chuyển tiếp từng phần: phải thấy đúng chữ ký ảnh rồi mới trả gì cho trình duyệt.
 */
export async function readDriveImage(
  userId: string,
  fileId: string,
  deps: DriveProvisionDeps = defaultImageDeps,
): Promise<{ status: "ok"; value: DescriptionImage | null } | DriveImageFailure> {
  return withDrive(userId, deps, "đọc được ảnh từ Drive", async (drive, signal) => {
    try {
      const { data: meta } = await drive.files.get({ fileId, fields: IMAGE_META_FIELDS }, { signal });
      if (meta.trashed || meta.appProperties?.taskeoRole !== IMAGE_ROLE) return null;
      if (Number(meta.size ?? 0) > DESCRIPTION_IMAGE_MAX_BYTES) return null;
      const media = drive.files as unknown as DriveMediaReader;
      const { data } = await media.get({ fileId, alt: "media" }, { signal, responseType: "arraybuffer" });
      const bytes = new Uint8Array(data);
      const type = detectImageType(bytes);
      return type ? { type, bytes } : null;
    } catch (error) {
      if (isDriveFileUnavailable(error)) return null;
      throw error;
    }
  });
}
