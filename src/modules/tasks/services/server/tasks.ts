import "server-only";
import type { Prisma } from "@prisma/client";
import { activityRows, taskActivityTypes, type NewActivityRow } from "@/shared/utils/records/activity-record";
import { DOC_MIME_TYPES } from "@/shared/utils/google/drive-files";
import { dueDateToDb } from "@/shared/utils/records/project-record";
import { MAX_FILES_PER_TASK } from "../files/task-files";
import { completedAtFor } from "@/shared/utils/tasks/task-completion";
import { taskFromRecord } from "../task-record";
import { taskUpdateMessage, type TaskUpdateMessageChanges } from "@/shared/utils/tasks/task-update-message";
import type { ActivityType, Priority, Task, TaskStatus } from "@/shared/types";
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from "@/shared/schemas";
import { prisma } from "@/core/db";
import { isForeignKeyViolation } from "@/core/prisma-errors";

// Chỉ đọc các cột `TaskRecord` cần; không trả userId, order. Dùng cho MỌI đường đọc / trả công việc
// (listTasks, getTask, create trong transaction, updateTask đọc lại qua getTask) để `linkedFileIds` không bao
// giờ lặng lẽ ra `[]`.
const taskSelect = {
  id: true,
  spaceId: true,
  projectId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  calendarEventId: true,
  createdAt: true,
  updatedAt: true,
  files: {
    where: { mimeType: { in: DOC_MIME_TYPES } },
    select: { driveFileId: true },
    orderBy: [{ createdAt: "asc" }, { driveFileId: "asc" }],
    take: MAX_FILES_PER_TASK,
  },
} satisfies Prisma.TaskSelect;

/** Số công việc tối đa của một người dùng: `createTask` chặn ở đây, `listTasks` cắt ở đây. */
export const MAX_TASKS_PER_USER = 2000;

/** Số lần đọc lại + ghi lại khi status bị PATCH khác đổi giữa lúc đọc và lúc ghi. */
const MAX_STATUS_RACE_RETRIES = 2;

/**
 * Cột đọc trước khi sửa: status / completedAt cho `completedAt`, các trường còn lại để bỏ qua giá trị không
 * đổi.
 */
const currentSelect = {
  status: true,
  completedAt: true,
  title: true,
  description: true,
  priority: true,
  dueDate: true,
  projectId: true,
} as const;

type CreateTaskResult =
  | { ok: true; task: Task }
  | { ok: false; reason: "invalid_project" | "invalid_space" | "space_mismatch" | "limit" };

type UpdateTaskResult = { ok: true; task: Task } | { ok: false; reason: "not_found" | "invalid_project" };

interface TaskFieldsData {
  title?: string;
  description?: string | null;
  priority?: Priority;
  dueDate?: Date | null;
}

interface TaskUpdateData extends TaskFieldsData {
  status?: TaskStatus;
  completedAt?: Date | null;
  projectId?: string | null;
  spaceId?: string;
}

type PlacementResult =
  | { ok: true; spaceId: string | null; projectId: string | null }
  | { ok: false; reason: "invalid_project" | "invalid_space" | "space_mismatch" };

/** Mô tả rỗng (schema đã trim) lưu `null`, để DB chỉ có một kiểu "không có mô tả". */
function descriptionToDb(description: string | undefined): string | null {
  return description ? description : null;
}

/** Giá trị hiện tại của các trường văn bản / ưu tiên / hạn chót, để bỏ qua trường gửi lại đúng giá trị cũ. */
interface CurrentTaskFields {
  title: string;
  description: string | null;
  priority: Priority;
  dueDate: Date | null;
}

/** Chỉ giữ các trường có trong input VÀ khác giá trị hiện tại (không gửi `undefined`, bỏ khoá lạ). */
function changedTaskFields(
  input: UpdateTaskInput,
  current: CurrentTaskFields,
): { data: TaskFieldsData; changes: TaskUpdateMessageChanges } {
  const { title, description, priority, dueDate } = input;
  const dueDateDb = dueDate === undefined ? undefined : dueDateToDb(dueDate);
  const titleChanged = title !== undefined && title !== current.title;
  const descriptionChanged = description !== undefined && descriptionToDb(description) !== current.description;
  const priorityChanged = priority !== undefined && priority !== current.priority;
  const dueDateChanged = dueDateDb !== undefined && dueDateDb?.getTime() !== current.dueDate?.getTime();
  return {
    data: {
      ...(titleChanged && { title }),
      ...(descriptionChanged && { description: descriptionToDb(description) }),
      ...(priorityChanged && { priority }),
      ...(dueDateChanged && { dueDate: dueDateDb }),
    },
    changes: {
      ...(titleChanged && { title }),
      ...(descriptionChanged && { description }),
      ...(priorityChanged && { priority }),
      ...(dueDateChanged && { dueDate }),
    },
  };
}

/** Không gian và tên của dự án nếu dự án thuộc người dùng; `null` khi không có hoặc của người khác. */
async function projectSpaceId(userId: string, projectId: string): Promise<{ spaceId: string; name: string } | null> {
  return prisma.project.findFirst({ where: { id: projectId, userId }, select: { spaceId: true, name: true } });
}

async function spaceBelongsToUser(userId: string, spaceId: string): Promise<boolean> {
  const space = await prisma.space.findFirst({ where: { id: spaceId, userId }, select: { id: true } });
  return space !== null;
}

/**
 * Xác định không gian / dự án khi tạo: có dự án → không gian theo dự án (gửi `spaceId` khác → lỗi); chỉ có
 * không gian → phải của người dùng; không có cả hai → cả hai `null` (như demo).
 */
async function resolvePlacement(userId: string, input: CreateTaskInput): Promise<PlacementResult> {
  const { projectId, spaceId } = input;
  if (typeof projectId === "string") {
    const project = await projectSpaceId(userId, projectId);
    if (!project) return { ok: false, reason: "invalid_project" };
    if (typeof spaceId === "string" && spaceId !== project.spaceId) return { ok: false, reason: "space_mismatch" };
    return { ok: true, spaceId: project.spaceId, projectId };
  }
  if (typeof spaceId === "string") {
    if (!(await spaceBelongsToUser(userId, spaceId))) return { ok: false, reason: "invalid_space" };
    return { ok: true, spaceId, projectId: null };
  }
  return { ok: true, spaceId: null, projectId: null };
}

/** Công việc của người dùng theo bộ lọc; không gian / dự án của người khác tự ra `[]`. */
export async function listTasks(userId: string, filter: ListTasksQuery): Promise<Task[]> {
  const { spaceId, projectId, status } = filter;
  const records = await prisma.task.findMany({
    where: {
      userId,
      ...(spaceId !== undefined && { spaceId }),
      ...(projectId !== undefined && { projectId }),
      ...(status !== undefined && { status }),
    },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: taskSelect,
    take: MAX_TASKS_PER_USER,
  });
  return records.map(taskFromRecord);
}

export async function getTask(userId: string, id: string): Promise<Task | null> {
  const record = await prisma.task.findFirst({ where: { id, userId }, select: taskSelect });
  return record ? taskFromRecord(record) : null;
}

/** Tạo công việc; dự án / không gian lạ, lệch không gian hoặc đủ giới hạn → `ok: false`. */
export async function createTask(userId: string, input: CreateTaskInput, now: Date = new Date()): Promise<CreateTaskResult> {
  const placement = await resolvePlacement(userId, input);
  if (!placement.ok) return placement;

  const { _count, _max } = await prisma.task.aggregate({ where: { userId }, _count: { _all: true }, _max: { order: true } });
  if (_count._all >= MAX_TASKS_PER_USER) return { ok: false, reason: "limit" };
  const order = _max.order === null ? 0 : _max.order + 1;

  try {
    // Interactive transaction: activity cần id công việc vừa tạo làm `entityId`. Trong callback chỉ gọi
    // `tx.*`; lỗi ném ra khiến Prisma rollback rồi ném lại lỗi gốc (còn `code`) ra ngoài.
    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          userId,
          spaceId: placement.spaceId,
          projectId: placement.projectId,
          title: input.title,
          description: descriptionToDb(input.description),
          ...(input.status !== undefined && { status: input.status }),
          ...(input.priority !== undefined && { priority: input.priority }),
          ...(input.dueDate !== undefined && { dueDate: dueDateToDb(input.dueDate) }),
          completedAt: completedAtFor<Date>("TODO", null, input.status ?? "TODO", now),
          order,
        },
        select: taskSelect,
      });
      await tx.activity.createMany({
        data: activityRows(userId, created.id, taskActivityTypes(null, input.status), now),
      });
      return created;
    });
    return { ok: true, task: taskFromRecord(record) };
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return { ok: false, reason: placement.projectId !== null ? "invalid_project" : "invalid_space" };
    }
    throw error;
  }
}

/**
 * `updateMany` rồi ghi `activities` trong cùng `$transaction` (lỗi ném ra → Prisma rollback cả hai). count 0
 * (bị xoá / của người khác) → `not_found`, không ghi activity.
 */
async function writeTaskUpdate(
  userId: string,
  id: string,
  data: TaskUpdateData,
  activities: NewActivityRow[],
  expectedStatus: TaskStatus,
): Promise<"ok" | "not_found" | "invalid_project"> {
  // Pha đang chạy khi lỗi ném ra.
  let step: "task" | "activity" = "task";
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const { count } = await tx.task.updateMany({
        where: { id, userId, ...(data.status !== undefined && { status: expectedStatus }) },
        data,
      });
      if (count === 0) return false;
      step = "activity";
      await tx.activity.createMany({ data: activities });
      return true;
    });
    return updated ? "ok" : "not_found";
  } catch (error) {
    if (step === "task" && isForeignKeyViolation(error)) return "invalid_project";
    throw error;
  }
}

/** Sửa các trường gửi lên trong MỘT `updateMany`. */
export async function updateTask(
  userId: string,
  id: string,
  input: UpdateTaskInput,
  now: Date = new Date(),
  attempt = 0,
): Promise<UpdateTaskResult> {
  const current = await prisma.task.findFirst({ where: { id, userId }, select: currentSelect });
  if (!current) return { ok: false, reason: "not_found" };

  const fields = changedTaskFields(input, current);
  let data: TaskUpdateData = fields.data;
  const changes: TaskUpdateMessageChanges = { ...fields.changes };
  let projectName: string | null = null;
  if (typeof input.projectId === "string" && input.projectId !== current.projectId) {
    const project = await projectSpaceId(userId, input.projectId);
    if (!project) return { ok: false, reason: "invalid_project" };
    data = { ...data, projectId: input.projectId, spaceId: project.spaceId };
    changes.projectId = input.projectId;
    projectName = project.name;
  } else if (input.projectId === null && current.projectId !== null) {
    data = { ...data, projectId: null };
    changes.projectId = null;
  }
  if (input.status !== undefined && input.status !== current.status) {
    const completedAt = completedAtFor<Date>(current.status, current.completedAt, input.status, now);
    data = { ...data, status: input.status, completedAt };
    changes.status = input.status;
  }

  // Không có gì để ghi (vd chỉ gửi status như cũ): bỏ qua updateMany, transaction và activity để không phụ
  // thuộc cách Prisma xử lý `data: {}` (count, @updatedAt).
  if (Object.keys(data).length > 0) {
    const types: ActivityType[] = ["task_updated", ...taskActivityTypes(current.status, data.status)];
    const message = taskUpdateMessage(changes, { projectName });
    const outcome = await writeTaskUpdate(
      userId,
      id,
      data,
      activityRows(userId, id, types, now, { task_updated: message }),
      current.status,
    );
    if (outcome === "not_found" && data.status !== undefined && attempt < MAX_STATUS_RACE_RETRIES) {
      const latest = await prisma.task.findFirst({ where: { id, userId }, select: { status: true } });
      if (latest && latest.status !== current.status) return updateTask(userId, id, input, now, attempt + 1);
    }
    if (outcome !== "ok") return { ok: false, reason: outcome };
  }

  const task = await getTask(userId, id);
  return task ? { ok: true, task } : { ok: false, reason: "not_found" };
}

/** Xoá công việc của người dùng; `false` khi không có hoặc của người khác. */
export async function deleteTask(userId: string, id: string): Promise<boolean> {
  const { count } = await prisma.task.deleteMany({ where: { id, userId } });
  return count > 0;
}
