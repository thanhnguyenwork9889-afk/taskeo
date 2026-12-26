import { addDays } from "@/shared/utils/dates/dates";
import type { ISODate, Task } from "@/shared/types";

// Thông báo hạn chót trong app.

/** Khoá localStorage lưu "chữ ký" danh sách thông báo lần cuối người dùng đã mở chuông. */
export const NOTIFICATIONS_SEEN_KEY = "taskeo:notifications-seen";

/** Số công việc tối đa liệt kê tên ở mỗi nhóm (phần còn lại chỉ nằm trong số đếm + liên kết "Xem tất cả"). */
export const NOTIFICATION_GROUP_PREVIEW = 3;

type NotificationGroupId = "overdue" | "today" | "tomorrow";

interface NotificationItem {
  id: string;
  title: string;
  dueDate: ISODate;
}

interface NotificationGroup {
  id: NotificationGroupId;
  /** Tổng số công việc thuộc nhóm. */
  count: number;
  /** Tối đa `NOTIFICATION_GROUP_PREVIEW` công việc, hạn chót sớm nhất trước. */
  items: NotificationItem[];
  /** Đường dẫn trang Công việc đã lọc đúng nhóm. */
  href: string;
}

const GROUP_ORDER: readonly NotificationGroupId[] = ["overdue", "today", "tomorrow"];

function groupOf(task: Pick<Task, "status" | "dueDate">, today: ISODate, tomorrow: ISODate): NotificationGroupId | null {
  if (task.status === "DONE" || task.dueDate === null) return null;
  if (task.dueDate < today) return "overdue";
  if (task.dueDate === today) return "today";
  return task.dueDate === tomorrow ? "tomorrow" : null;
}

/**
 * Các nhóm thông báo từ danh sách công việc: quá hạn, hạn hôm nay, hạn ngày mai (chỉ việc chưa xong, có hạn
 * chót).
 */
export function buildNotifications(tasks: readonly Task[], today: ISODate): NotificationGroup[] {
  const tomorrow = addDays(today, 1);
  const buckets: Record<NotificationGroupId, NotificationItem[]> = { overdue: [], today: [], tomorrow: [] };
  for (const task of tasks) {
    const group = groupOf(task, today, tomorrow);
    if (group !== null && task.dueDate !== null) buckets[group].push({ id: task.id, title: task.title, dueDate: task.dueDate });
  }
  return GROUP_ORDER.flatMap((id) => {
    const items = buckets[id];
    if (items.length === 0) return [];
    const sorted = [...items].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
    return [{ id, count: sorted.length, items: sorted.slice(0, NOTIFICATION_GROUP_PREVIEW), href: `/tasks?due=${id}` }];
  });
}

/** Tổng số thông báo (công việc) ở mọi nhóm. */
export function notificationCount(groups: readonly NotificationGroup[]): number {
  return groups.reduce((sum, group) => sum + group.count, 0);
}

/** Chữ ký của danh sách: đổi khi có công việc vào / ra khỏi một nhóm (kể cả khi sang ngày mới, vì nhóm đổi). */
export function notificationSignature(groups: readonly NotificationGroup[], today: ISODate): string {
  if (groups.length === 0) return "";
  return `${today}|${groups.map((group) => `${group.id}:${group.count}`).join(",")}`;
}
