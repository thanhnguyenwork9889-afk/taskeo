import "server-only";
import { activityRows } from "@/shared/utils/records/activity-record";
import { dueDateToDb, projectFromRecord, type ProjectRecord } from "@/shared/utils/records/project-record";
import type { Project, ProjectStatus } from "@/shared/types";
import type { CreateProjectInput, UpdateProjectInput } from "@/shared/schemas";
import { prisma } from "@/core/db";
import { isRecordNotFound, isUniqueViolation } from "@/core/prisma-errors";
import { ensureSpaceFolderId, saveDriveFolderId } from "@/core/google/drive-folders/drive-folder-sync";
import { keepAliveAfterResponse } from "@/core/google/after-response";
import { withoutGoogleDeadline, type GooglePhase } from "@/core/google/deadline";
import { detachDriveFolder, renameDriveFolder } from "@/core/google/drive-folders/drive-folder-lifecycle";
import { moveDriveFolderFiles } from "@/core/google/drive-folders/drive-folder-move";
import { provisionProjectFolder } from "@/core/google/drive-folders/drive-provision";
import { MAX_PROJECTS_PER_SPACE } from "@/shared/constants/limits";

// Chỉ đọc các cột `ProjectRecord` cần; không trả userId, order, driveFolderId, createdAt.
const projectSelect = {
  id: true,
  spaceId: true,
  name: true,
  description: true,
  status: true,
  dueDate: true,
} as const;

export { MAX_PROJECTS_PER_SPACE };

/** Trần cho danh sách mọi dự án của một người dùng (`listAllProjects`). */
export const MAX_PROJECTS_PER_USER = 1000;

type CreateProjectResult =
  | { ok: true; project: Project }
  | { ok: false; reason: "not_found" | "conflict" | "limit" };

type UpdateProjectResult = { ok: true; project: Project } | { ok: false; reason: "not_found" | "conflict" };

interface ProjectFieldsData {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
  dueDate?: Date | null;
}

/** Mô tả rỗng (schema đã trim) lưu `null`, để DB chỉ có một kiểu "không có mô tả". */
function descriptionToDb(description: string | undefined): string | null {
  return description ? description : null;
}

/** Chỉ giữ trường cho phép sửa và có mặt trong input (không gửi `undefined`, bỏ khoá lạ). */
function pickProjectFields(input: UpdateProjectInput): ProjectFieldsData {
  const { name, description, status, dueDate } = input;
  return {
    ...(name !== undefined && { name }),
    ...(description !== undefined && { description: descriptionToDb(description) }),
    ...(status !== undefined && { status }),
    ...(dueDate !== undefined && { dueDate: dueDateToDb(dueDate) }),
  };
}

async function spaceBelongsToUser(userId: string, spaceId: string): Promise<boolean> {
  const space = await prisma.space.findFirst({ where: { id: spaceId, userId }, select: { id: true } });
  return space !== null;
}

/** Không gian của người dùng kèm tên / thư mục Drive (cho `provisionAndSaveFolders`); `null` khi không có. */
function findOwnedSpace(
  userId: string,
  spaceId: string,
): Promise<{ id: string; name: string; driveFolderId: string | null } | null> {
  return prisma.space.findFirst({
    where: { id: spaceId, userId },
    select: { id: true, name: true, driveFolderId: true },
  });
}

const PROJECTS_LOG = { prefix: "[projects]" } as const;

/**
 * Tạo thư mục Drive cho dự án vừa tạo (trong thư mục không gian) rồi lưu id. Các hàm `provision*` không ném;
 * lỗi DB chỉ log — không làm hỏng kết quả tạo dự án.
 */
async function provisionAndSaveFolders(
  userId: string,
  space: { id: string; name: string; driveFolderId: string | null },
  project: { id: string; name: string },
): Promise<void> {
  const logContext = { userId, spaceId: space.id, projectId: project.id };
  const parentFolderId = await ensureSpaceFolderId(userId, space, {
    ...PROJECTS_LOG,
    context: { projectId: project.id },
  });
  if (!parentFolderId) return;
  const projectFolderId = await provisionProjectFolder(userId, { spaceId: space.id, parentFolderId, project });
  if (!projectFolderId) return;
  await saveDriveFolderId(
    () =>
      prisma.project.updateMany({
        where: { id: project.id, userId },
        data: { driveFolderId: projectFolderId },
      }),
    PROJECTS_LOG,
    logContext,
  );
}

/**
 * Thoát ký tự đại diện của LIKE/ILIKE để so khớp nguyên văn. Thoát `\` trước, nếu không `\` vừa thêm cho
 * `%`/`_` sẽ bị nhân đôi.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** Có dự án khác cùng tên (không phân biệt hoa thường) trong không gian; DB unique thì phân biệt. */
async function nameTaken(userId: string, spaceId: string, name: string, excludeId?: string): Promise<boolean> {
  const duplicate = await prisma.project.findFirst({
    where: {
      userId,
      spaceId,
      // Prisma dịch `equals` + `mode: "insensitive"` thành `"name" ILIKE $n` và KHÔNG thoát giá trị (đã kiểm
      // bằng log SQL), nên `_`/`%` trong tên thành ký tự đại diện (`Q1_plan` khớp `Q1xplan`, `%` khớp mọi tên
      // → 409 sai).
      name: { equals: escapeLikePattern(name), mode: "insensitive" },
      ...(excludeId !== undefined && { NOT: { id: excludeId } }),
    },
    select: { id: true },
  });
  return duplicate !== null;
}

/** Dự án của không gian; `null` khi không gian không có hoặc của người khác. */
export async function listProjects(userId: string, spaceId: string): Promise<Project[] | null> {
  if (!(await spaceBelongsToUser(userId, spaceId))) return null;
  const records = await prisma.project.findMany({
    where: { userId, spaceId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: projectSelect,
    take: MAX_PROJECTS_PER_SPACE,
  });
  return records.map(projectFromRecord);
}

/** Mọi dự án của người dùng, không phân biệt không gian (cho hộp thoại tìm kiếm Ctrl+K). */
export async function listAllProjects(userId: string): Promise<Project[]> {
  const records = await prisma.project.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: projectSelect,
    take: MAX_PROJECTS_PER_USER,
  });
  return records.map(projectFromRecord);
}

export async function getProject(userId: string, id: string): Promise<Project | null> {
  const record = await prisma.project.findFirst({ where: { id, userId }, select: projectSelect });
  return record ? projectFromRecord(record) : null;
}

/** Tạo dự án trong không gian của người dùng; không gian lạ / đủ giới hạn / trùng tên → `ok: false`. */
export async function createProject(
  userId: string,
  spaceId: string,
  input: CreateProjectInput,
  now: Date = new Date(),
): Promise<CreateProjectResult> {
  const space = await findOwnedSpace(userId, spaceId);
  if (!space) return { ok: false, reason: "not_found" };
  // count / aggregate rồi create không atomic: hai POST đồng thời có thể cùng `order` (max + 1) hoặc vượt
  // MAX_PROJECTS_PER_SPACE một chút. Dùng max + 1 thay cho count để không trùng sau khi xoá.
  const { _count, _max } = await prisma.project.aggregate({
    where: { userId, spaceId },
    _count: { _all: true },
    _max: { order: true },
  });
  if (_count._all >= MAX_PROJECTS_PER_SPACE) return { ok: false, reason: "limit" };
  if (await nameTaken(userId, spaceId, input.name)) return { ok: false, reason: "conflict" };
  const order = _max.order === null ? 0 : _max.order + 1;

  let record: ProjectRecord;
  try {
    // Interactive transaction: activity cần id dự án vừa tạo làm `entityId`. Trong callback chỉ gọi `tx.*`;
    // lỗi ném ra khiến Prisma rollback rồi ném lại lỗi gốc (còn `code`) ra ngoài.
    record = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          userId,
          spaceId,
          name: input.name,
          description: descriptionToDb(input.description),
          ...(input.status !== undefined && { status: input.status }),
          ...(input.dueDate !== undefined && { dueDate: dueDateToDb(input.dueDate) }),
          order,
        },
        select: projectSelect,
      });
      await tx.activity.createMany({ data: activityRows(userId, created.id, ["project_created"], now) });
      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }

  // Ngoài try/catch ở trên: lỗi khi ghi id thư mục không được hiểu nhầm thành P2002 → conflict.
  await provisionAndSaveFolders(userId, space, { id: record.id, name: record.name });
  return { ok: true, project: projectFromRecord(record) };
}

/** Sửa các trường gửi lên; dự án lạ → `not_found`, đổi tên trùng trong không gian → `conflict`. */
export async function updateProject(
  userId: string,
  id: string,
  input: UpdateProjectInput,
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<UpdateProjectResult> {
  const current = await prisma.project.findFirst({
    where: { id, userId },
    select: { spaceId: true, name: true },
  });
  if (!current) return { ok: false, reason: "not_found" };
  if (input.name !== undefined && (await nameTaken(userId, current.spaceId, input.name, id))) {
    return { ok: false, reason: "conflict" };
  }

  try {
    const { count } = await prisma.project.updateMany({ where: { id, userId }, data: pickProjectFields(input) });
    if (count === 0) return { ok: false, reason: "not_found" };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }

  const updated = await prisma.project.findFirst({
    where: { id, userId },
    select: { ...projectSelect, driveFolderId: true },
  });
  if (!updated) return { ok: false, reason: "not_found" };
  const project = projectFromRecord(updated);
  if (input.name !== undefined && input.name !== current.name && updated.driveFolderId) {
    const folder = { folderId: updated.driveFolderId, name: project.name, kind: "project" } as const;
    await inGooglePhase(() => renameDriveFolder(userId, folder));
  }
  return { ok: true, project };
}

/**
 * Xoá dự án, công việc giữ lại với `projectId = null`. `where` phải có `userId`: id của người khác → `false`.
 */
export async function deleteProject(userId: string, id: string): Promise<boolean> {
  let deleted: { name: string; driveFolderId: string | null; space: { id: string; driveFolderId: string | null } };
  try {
    deleted = await prisma.project.delete({
      where: { id, userId },
      select: { name: true, driveFolderId: true, space: { select: { id: true, driveFolderId: true } } },
    });
  } catch (error) {
    if (isRecordNotFound(error)) return false;
    throw error;
  }
  const { name, driveFolderId: projectFolderId, space } = deleted;
  if (projectFolderId) {
    void keepAliveAfterResponse(async () => {
      if (space.driveFolderId) {
        await moveDriveFolderFiles(userId, {
          fromFolderId: projectFolderId,
          toFolderId: space.driveFolderId,
          spaceId: space.id,
        });
      }
      await detachDriveFolder(userId, { folderId: projectFolderId, name, kind: "project" });
    }, "Không dọn được thư mục Drive của dự án đã xoá");
  }
  return true;
}
