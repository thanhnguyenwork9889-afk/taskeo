"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useWorkspace } from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { control, cx } from "@/shared/components/ui/styles";
import { NOTIFICATION_GROUP_LABEL } from "@/shared/constants/labels";
import { TASK_QUERY_PARAM } from "@/shared/constants/task-query-param";
import { formatDayMonth } from "@/shared/utils/dates";
import { useNotificationsSeen } from "../hooks/use-notifications-seen";
import { buildNotifications, notificationCount, notificationSignature } from "../services/notifications";

interface NotificationsMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

/**
 * Chuông thông báo hạn chót (T094): quá hạn / hạn hôm nay / hạn ngày mai, tính từ công việc đang có (xem
 * `services/notifications.ts`). Chấm báo hiện khi danh sách khác lần người dùng mở chuông gần nhất; mở panel là
 * đã xem. Mỗi nhóm kèm vài việc đầu (liên kết mở thẳng drawer) và liên kết "Xem tất cả" tới danh sách đã lọc.
 */
export function NotificationsMenu({ open, onToggle, onClose }: NotificationsMenuProps) {
  const { tasks } = useWorkspace();
  const { today } = useUI();
  const [seen, markSeen] = useNotificationsSeen();
  const groups = buildNotifications(tasks, today);
  const total = notificationCount(groups);
  const signature = notificationSignature(groups, today);
  const unseen = seen !== null && signature !== "" && seen !== signature;

  const toggle = () => {
    if (!open && signature !== seen) markSeen(signature);
    onToggle();
  };

  return (
    <>
      <button
        type="button"
        aria-label={unseen ? `Thông báo, có ${total} công việc đến hạn chưa xem` : "Thông báo"}
        aria-expanded={open}
        onClick={toggle}
        className={cx(control, "relative flex w-11 items-center justify-center text-[#666675]")}
      >
        <Bell className="h-5 w-5" aria-hidden />
        {unseen && <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-[#E69383]" />}
      </button>
      {open && (
        <div className="absolute right-0 top-14 z-20 max-h-[70vh] w-80 overflow-y-auto rounded-xl border border-[#EAEAF0] bg-white p-5 shadow-lg">
          <h3 className="font-semibold">Thông báo</h3>
          {groups.length === 0 ? (
            <p className="mt-3 text-sm leading-6 text-muted">Không có công việc đến hạn hôm nay hoặc quá hạn. Tuyệt vời!</p>
          ) : (
            <div className="mt-3 space-y-4">
              {groups.map((group) => (
                <section key={group.id} aria-label={NOTIFICATION_GROUP_LABEL[group.id]}>
                  <p className="text-sm font-medium">
                    {NOTIFICATION_GROUP_LABEL[group.id]} <span className="text-muted">({group.count})</span>
                  </p>
                  <ul className="mt-1">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={`/tasks?${TASK_QUERY_PARAM}=${encodeURIComponent(item.id)}`}
                          onClick={onClose}
                          className={cx(control, "flex items-center justify-between gap-3 px-1 text-sm hover:bg-brand-faint")}
                        >
                          <span className="min-w-0 truncate">{item.title}</span>
                          <span className="shrink-0 text-xs text-muted">{formatDayMonth(item.dueDate)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {group.count > group.items.length && (
                    <Link href={group.href} onClick={onClose} className={cx(control, "inline-flex items-center text-sm text-brand-ink")}>
                      Xem tất cả ({group.count})
                    </Link>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
