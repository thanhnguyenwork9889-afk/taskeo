import "server-only";
import { DEFAULT_SPACE_ICON, SPACE_PALETTE } from "@/shared/constants/labels";
import { spaceFromRecord } from "../space-record";
import type { Space } from "@/shared/types/types";
import type { CreateSpaceInput, UpdateSpaceInput } from "@/shared/schemas/validation";
import { prisma } from "@/core/db";
import { withoutGoogleDeadline, type GooglePhase } from "@/core/google/deadline";
// Import tĩnh an toàn: drive-provision chỉ nạp `googleapis` (động) khi user đã có drive.file.
import { provisionSpaceFolder } from "@/core/google/drive-provision";
// Như trên: drive-folder-lifecycle chỉ `import type` googleapis và dùng `defaultDeps` của drive-provision.
import { detachDriveFolder, renameDriveFolder } from "@/core/google/drive-folder-lifecycle";
import { MAX_SPACES } from "@/shared/constants/limits";

// Chỉ đọc các cột `SpaceRecord` cần; không trả userId, order, createdAt.
const spaceSelect = {
  id: true,
  name: true,
  description: true,
  color: true,
  icon: true,
  driveFolderId: true,
} as const;

export { MAX_SPACES };

export type CreateSpaceResult = { ok: true; space: Space } | { ok: false; reason: "limit" };

type SpaceFieldsData = Partial<Pick<Space, "name" | "color" | "icon">> & { description?: string | null };

/** Mô tả rỗng (schema đã trim) lưu `null`, để DB chỉ có một kiểu "không có mô tả". */
function descriptionToDb(description: string | undefined): string | null {
  return description ? description : null;
}

/**
 * Chỉ giữ các trường cho phép sửa và có mặt trong input (không gửi `undefined`, bỏ khoá lạ).
 * `description: ""` → `null` để xoá mô tả.
 */
function pickSpaceFields(input: UpdateSpaceInput): SpaceFieldsData {
  const { name, description, color, icon } = input;
  return {
    ...(name !== undefined && { name }),
    ...(description !== undefined && { description: descriptionToDb(description) }),
    ...(color !== undefined && { color }),
    ...(icon !== undefined && { icon }),
  };
}

export async function listSpaces(userId: string): Promise<Space[]> {
  const records = await prisma.space.findMany({
    where: { userId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: spaceSelect,
    take: MAX_SPACES,
  });
  return records.map(spaceFromRecord);
}

export async function getSpace(userId: string, id: string): Promise<Space | null> {
  const record = await prisma.space.findFirst({ where: { id, userId }, select: spaceSelect });
  return record ? spaceFromRecord(record) : null;
}

/**
 * Ghi `driveFolderId` cho không gian vừa tạo (best-effort). Trả id đã lưu, hoặc `null` khi
 * không ghi được (không gian vừa bị xoá, DB lỗi). Không log `message` của lỗi Prisma.
 */
async function saveSpaceDriveFolderId(userId: string, spaceId: string, folderId: string): Promise<string | null> {
  try {
    const { count } = await prisma.space.updateMany({
      where: { id: spaceId, userId },
      data: { driveFolderId: folderId },
    });
    return count > 0 ? folderId : null;
  } catch (error) {
    console.error("[spaces] Không lưu được driveFolderId", {
      userId,
      spaceId,
      error: error instanceof Error ? error.name : "unknown",
    });
    return null;
  }
}

/**
 * Tạo không gian; đã đủ `MAX_SPACES` thì không tạo và trả `{ ok: false, reason: "limit" }`.
 * Sau khi ghi DB, thử tạo thư mục Drive (chỉ khi user có `drive.file`) và lưu `driveFolderId`.
 * Drive / ghi id lỗi không làm hỏng việc tạo: không gian vẫn trả về với `driveFolderId: null`.
 */
export async function createSpace(userId: string, input: CreateSpaceInput): Promise<CreateSpaceResult> {
  // count rồi create không atomic: hai POST đồng thời có thể trùng `order` / màu mặc định
  // hoặc vượt MAX_SPACES một chút. Chấp nhận vì `order` chỉ dùng để sắp xếp.
  const count = await prisma.space.count({ where: { userId } });
  if (count >= MAX_SPACES) return { ok: false, reason: "limit" };
  const record = await prisma.space.create({
    data: {
      userId,
      name: input.name,
      // Thiếu hoặc rỗng → null; spaceFromRecord đổi null → "".
      description: descriptionToDb(input.description),
      color: input.color ?? SPACE_PALETTE[count % SPACE_PALETTE.length].color,
      icon: input.icon ?? DEFAULT_SPACE_ICON,
      order: count,
    },
    select: spaceSelect,
  });
  const folderId = await provisionSpaceFolder(userId, { id: record.id, name: record.name });
  const driveFolderId = folderId ? await saveSpaceDriveFolderId(userId, record.id, folderId) : null;
  return { ok: true, space: spaceFromRecord({ ...record, driveFolderId }) };
}

/**
 * Sửa không gian của người dùng; trả `null` khi không thấy (id của người khác).
 * Có `name` trong input: đọc tên cũ trước, sau khi ghi DB nếu tên thực sự đổi và không gian có
 * `driveFolderId` thì đổi tên thư mục Drive theo (best-effort, `renameDriveFolder` không ném; lỗi Drive
 * không đổi kết quả). Không có `name` → không đọc trước, không gọi Drive.
 */
export async function updateSpace(
  userId: string,
  id: string,
  input: UpdateSpaceInput,
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<Space | null> {
  const old =
    input.name !== undefined ? await prisma.space.findFirst({ where: { id, userId }, select: { name: true } }) : null;
  const { count } = await prisma.space.updateMany({ where: { id, userId }, data: pickSpaceFields(input) });
  if (count === 0) return null;
  const space = await getSpace(userId, id);
  if (old && space && space.driveFolderId && space.name !== old.name) {
    const folder = { folderId: space.driveFolderId, name: space.name, kind: "space" } as const;
    await inGooglePhase(() => renameDriveFolder(userId, folder));
  }
  return space;
}

/** Không tìm thấy bản ghi để xoá (`P2025`); kiểm `code` để không phải import lớp lỗi của Prisma. */
function isRecordNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2025";
}

/**
 * Xoá không gian của người dùng; project/task con bị xoá theo cascade trong schema. Trả `false` khi
 * không thấy (id của người khác, `P2025`); lỗi DB khác vẫn ném.
 * Đọc tên + `driveFolderId` và xoá trong một câu lệnh (`delete` với `where` có `userId`). Có thư mục Drive
 * → **giữ** thư mục, đổi tên theo tên cũ thành "… (đã xoá khỏi Taskeo)" và gỡ appProperties
 * (`detachDriveFolder`, best-effort, không ném). Thư mục con của các dự án vẫn nằm nguyên trong thư mục
 * không gian được giữ lại.
 */
export async function deleteSpace(
  userId: string,
  id: string,
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<boolean> {
  let deleted: { name: string; driveFolderId: string | null };
  try {
    deleted = await prisma.space.delete({ where: { id, userId }, select: { name: true, driveFolderId: true } });
  } catch (error) {
    if (isRecordNotFound(error)) return false;
    throw error;
  }
  if (deleted.driveFolderId) {
    const folder = { folderId: deleted.driveFolderId, name: deleted.name, kind: "space" } as const;
    await inGooglePhase(() => detachDriveFolder(userId, folder));
  }
  return true;
}
