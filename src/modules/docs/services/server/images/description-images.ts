import "server-only";
import { prisma } from "@/core/db";
import { remainingGoogleDeadlineMs } from "@/core/google/deadline";
import { ensureProjectFolderId, ensureSpaceFolderId } from "@/core/google/drive-folders/drive-folder-sync";
import { hasGoogleScope } from "@/core/google/oauth/granted-scopes";
import { GOOGLE_SCOPES } from "@/core/google/oauth/scopes";
import { MIN_CREATE_FILE_BUDGET_MS } from "@/shared/constants/timeouts";
import type { ImageOwner } from "@/shared/schemas";
import { detectImageType } from "@/shared/utils/google/description-images";
import { toDriveFolderName } from "@/shared/utils/google/drive-folder-name";
import { createDriveImage, readDriveImage, type DescriptionImage } from "./google-drive-images";

const LOG = { prefix: "[images]" } as const;
const DEFAULT_IMAGE_NAME = "Hình trong mô tả";
const folderSelect = { id: true, name: true, driveFolderId: true } as const;

type FolderRow = { id: string; name: string; driveFolderId: string | null };

interface ImageTarget {
  space: FolderRow | null;
  project: FolderRow | null;
}

/** Không gian / dự án chứa công việc hoặc dự án của user; `null` khi không thuộc user. */
async function loadTarget(userId: string, owner: ImageOwner): Promise<ImageTarget | null> {
  if ("taskId" in owner) {
    return prisma.task.findFirst({
      where: { id: owner.taskId, userId },
      select: { space: { select: folderSelect }, project: { select: folderSelect } },
    });
  }
  const project = await prisma.project.findFirst({
    where: { id: owner.projectId, userId },
    select: { ...folderSelect, space: { select: folderSelect } },
  });
  return project && { space: project.space, project };
}

type Failure = { ok: false; reason: "not_found" | "unsupported_type" | "drive_not_connected" | "drive_error" };

/** `folderId: null` = thư mục gốc của Zest Desk (công việc chưa thuộc không gian nào). */
async function resolveFolder(userId: string, { space, project }: ImageTarget): Promise<{ folderId: string | null } | null> {
  if (!space) return { folderId: null };
  const folderId = project
    ? await ensureProjectFolderId(userId, { space, project }, LOG)
    : await ensureSpaceFolderId(userId, space, LOG);
  return folderId ? { folderId } : null;
}

export interface UploadImageInput {
  owner: ImageOwner;
  name: string;
  bytes: Uint8Array;
}

/** Lưu ảnh của một mô tả vào thư mục Drive của dự án, không có thì của không gian, không có nữa thì thư mục gốc. */
export async function uploadDescriptionImage(
  userId: string,
  { owner, name, bytes }: UploadImageInput,
): Promise<{ ok: true; id: string } | Failure> {
  const type = detectImageType(bytes);
  if (!type) return { ok: false, reason: "unsupported_type" };
  const target = await loadTarget(userId, owner);
  if (!target) return { ok: false, reason: "not_found" };
  if (!(await hasGoogleScope(userId, GOOGLE_SCOPES.drive))) return { ok: false, reason: "drive_not_connected" };

  const folder = await resolveFolder(userId, target);
  if (!folder) return { ok: false, reason: "drive_error" };
  const remaining = remainingGoogleDeadlineMs();
  if (remaining !== undefined && remaining < MIN_CREATE_FILE_BUDGET_MS) {
    console.warn(`${LOG.prefix} Không còn đủ thời gian để tải ảnh lên`, { userId });
    return { ok: false, reason: "drive_error" };
  }

  const created = await createDriveImage(userId, {
    name: toDriveFolderName(name, DEFAULT_IMAGE_NAME),
    type,
    bytes,
    parentId: folder.folderId,
  });
  if (created.status === "ok") return { ok: true, id: created.value };
  return { ok: false, reason: created.status === "not_connected" ? "drive_not_connected" : "drive_error" };
}

/** Đọc ảnh bằng quyền Drive của chính user, nên không thấy được ảnh của người khác. */
export async function readDescriptionImage(
  userId: string,
  fileId: string,
): Promise<{ ok: true; image: DescriptionImage } | Failure> {
  const read = await readDriveImage(userId, fileId);
  if (read.status === "not_connected") return { ok: false, reason: "drive_not_connected" };
  if (read.status === "error") return { ok: false, reason: "drive_error" };
  return read.value ? { ok: true, image: read.value } : { ok: false, reason: "not_found" };
}
