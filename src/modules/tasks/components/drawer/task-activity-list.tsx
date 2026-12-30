import { formatDateTime } from "@/shared/utils/dates/dates";
import type { Activity } from "@/shared/types";

/** Nhật ký hoạt động của một công việc, mới nhất trước. */
export function TaskActivityList({ log }: { log: readonly Activity[] }) {
  if (log.length === 0) return <p className="text-sm leading-6 text-muted">Chưa có thay đổi. Hoạt động chỉnh sửa sẽ xuất hiện tại đây.</p>;
  return (
    <ol>
      {log.map((entry) => (
        <li key={entry.id} className="group flex gap-3">
          <span className="flex flex-col items-center" aria-hidden>
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" />
            <span className="mt-1 w-px flex-1 bg-line group-last:hidden" />
          </span>
          <div className="min-w-0 pb-5">
            <p className="break-words text-sm leading-5">{entry.message}</p>
            <p className="mt-1 text-xs text-muted">Bạn · {formatDateTime(entry.createdAt)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
