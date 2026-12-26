import type { SpaceStyle } from "@/shared/components/ui/space-style-picker";
import type { DocKind, Priority, WorkspaceState } from "@/shared/types/types";
import { isValidCalendarDate } from "@/shared/utils/dates";
import { projectNameExists, WORKSPACE_ACTION_MESSAGE, type NewFileInput, type NewSpaceInput, type NewTaskInput } from "@/modules/workspace";

// Hàm thuần của hộp thoại tạo mới (`create-dialog.tsx`, T029 · P7): từ giá trị form dựng **mô tả thao
// tác** (gọi `createSpace` / `createProject` / `createTask` / `createDemoFile` của
// `useWorkspaceActions()` với input nào) thay cho recipe chạy thẳng trên store, để cùng một form
// chạy được cả demo lẫn configured (API sinh id, dialog chờ kết quả rồi mới đóng / điều hướng).

export type CreateKind = "task" | "space" | "project" | "doc";

export interface CreateFormValues {
  title: string;
  spaceId: string;
  projectId: string;
  docKind: DocKind;
  description: string;
  style: SpaceStyle;
  /** Giá trị ô ngày (`YYYY-MM-DD`), rỗng = không có hạn. Chỉ dùng khi tạo công việc, như `priority`. */
  dueDate: string;
  priority: Priority;
}

export type CreatePlan =
  | { kind: "space"; input: NewSpaceInput }
  | { kind: "project"; spaceId: string; name: string }
  | { kind: "task"; input: NewTaskInput }
  | { kind: "doc"; input: NewFileInput }
  /** `field`: nơi hộp thoại hiện lỗi (dưới ô Tên hay dòng lỗi chung). */
  | { kind: "error"; field: "name" | "form"; message: string };

export const CREATE_PLAN_MESSAGE = {
  emptyName: WORKSPACE_ACTION_MESSAGE.emptyName,
  noSpace: "Hãy tạo một không gian trước.",
  invalidDueDate: "Hạn chót không hợp lệ.",
  duplicateProject: WORKSPACE_ACTION_MESSAGE.duplicateProject,
} as const;

/** Thao tác cần gọi cho loại `kind`; lỗi phát hiện được ngay ở client (tên chỉ có khoảng trắng, chưa có không gian, trùng tên dự án). */
export function createPlanFor(kind: CreateKind, values: CreateFormValues, workspace: WorkspaceState): CreatePlan {
  const { title, spaceId, docKind, description, style } = values;
  const projectId = values.projectId || null;
  if (!title.trim()) return { kind: "error", field: "name", message: CREATE_PLAN_MESSAGE.emptyName };
  if (kind === "space") {
    return { kind, input: { name: title, description, color: style.color, icon: style.icon } };
  }
  if (!spaceId) return { kind: "error", field: "form", message: CREATE_PLAN_MESSAGE.noSpace };
  if (kind === "project") {
    if (projectNameExists(workspace, spaceId, title)) {
      return { kind: "error", field: "name", message: CREATE_PLAN_MESSAGE.duplicateProject };
    }
    return { kind, spaceId, name: title };
  }
  if (kind === "doc") return { kind, input: { name: title, kind: docKind, spaceId, projectId } };
  if (values.dueDate && !isValidCalendarDate(values.dueDate)) {
    return { kind: "error", field: "form", message: CREATE_PLAN_MESSAGE.invalidDueDate };
  }
  return { kind, input: { title, spaceId, projectId, dueDate: values.dueDate || null, priority: values.priority } };
}

/** Trang mở sau khi tạo xong: không gian / dự án mới → trang chi tiết của nó (id đã encode); còn lại ở nguyên chỗ. */
export function createdHref(kind: CreateKind, id: string): string | null {
  if (kind === "space") return `/spaces/${encodeURIComponent(id)}`;
  if (kind === "project") return `/projects/${encodeURIComponent(id)}`;
  return null;
}
