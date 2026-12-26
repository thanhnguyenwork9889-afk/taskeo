import { ACTIVITY_MESSAGE, PRIORITY_LABEL, STATUS_LABEL } from "@/shared/constants/labels";
import type { Task } from "@/shared/types";
import { fitActivityMessage } from "@/shared/utils/records/activity-record";

export type TaskUpdateMessageChanges = Partial<
  Pick<Task, "title" | "description" | "status" | "priority" | "dueDate" | "projectId">
>;

interface TaskUpdateMessageContext {
  projectName?: string | null;
}

/** Các trường được tính khi dựng câu; khoá khác (linkedFileIds, addToCalendar…) bị bỏ qua. */
const MESSAGE_FIELDS = ["title", "description", "status", "priority", "dueDate", "projectId"] as const;

/**
 * Câu mô tả `task_updated` cho một lần sửa công việc (demo và server dùng chung).
 * - Đúng một trường khác `undefined` → câu riêng của trường đó.
 * - Không trường nào, từ hai trường trở lên, hoặc đổi dự án mà thiếu tên → câu chung.
 */
export function taskUpdateMessage(changes: TaskUpdateMessageChanges, ctx: TaskUpdateMessageContext = {}): string {
  const fields = MESSAGE_FIELDS.filter((field) => changes[field] !== undefined);
  if (fields.length !== 1) return ACTIVITY_MESSAGE.task_updated;

  const { priority, status } = changes;
  switch (fields[0]) {
    case "title":
      return "Cập nhật tên công việc";
    case "description":
      return "Cập nhật mô tả";
    case "dueDate":
      return "Cập nhật hạn chót";
    case "priority":
      if (priority === undefined) return ACTIVITY_MESSAGE.task_updated;
      return `Đặt ưu tiên: ${PRIORITY_LABEL[priority]}`;
    case "status":
      if (status === undefined) return ACTIVITY_MESSAGE.task_updated;
      return `Chuyển sang ${STATUS_LABEL[status].toLowerCase()}`;
    case "projectId":
      return projectMessage(changes.projectId ?? null, ctx.projectName);
  }
}

/** Gắn dự án có tên → "Chuyển đến dự án <tên>"; bỏ gắn → "Bỏ gắn dự án"; thiếu tên → câu chung. */
function projectMessage(projectId: string | null, projectName: string | null | undefined): string {
  if (projectId === null) return "Bỏ gắn dự án";
  if (!projectName?.trim()) return ACTIVITY_MESSAGE.task_updated;
  return `Chuyển đến dự án ${projectName}`;
}

/** Câu `task_updated` khi bật / tắt đồng bộ lịch của công việc (demo và server dùng chung). */
export const TASK_CALENDAR_ACTIVITY_MESSAGE = {
  enabled: "Bật đồng bộ lịch",
  disabled: "Tắt đồng bộ lịch",
} as const;

/**
 * Câu `task_updated` khi liên kết một file vào công việc; tên giữ nguyên, không trim, quá dài thì cắt tên +
 * "…".
 */
export function taskFileLinkMessage(name: string): string {
  return fitActivityMessage("Liên kết ", name);
}

/**
 * Câu `task_updated` khi bỏ liên kết một file khỏi công việc; tên giữ nguyên, không trim, quá dài thì cắt tên
 * + "…".
 */
export function taskFileUnlinkMessage(name: string): string {
  return fitActivityMessage("Bỏ liên kết ", name);
}
