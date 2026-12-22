"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { actionErrorPlacement, useWorkspaceActions } from "@/modules/workspace";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import { control, cx, dangerButton } from "@/shared/components/ui/styles";
import { usePending } from "@/shared/hooks/use-pending";
import type { Task } from "@/shared/types/types";

interface TaskDeleteDialogProps {
  task: Task;
  onClose: () => void;
  /** Gọi sau khi xoá thành công; có thể chạy khi hộp thoại đã unmount vì công việc đã biến khỏi state. */
  onDeleted: () => void;
}

/** Xác nhận xoá công việc; configured còn xoá sự kiện Google Calendar đi kèm (server làm, T030). */
export function TaskDeleteDialog({ task, onClose, onDeleted }: TaskDeleteDialogProps) {
  const { notify } = useUI();
  const { isDemo } = useViewer();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  const [error, setError] = useState("");

  const confirm = () =>
    void run(async (active) => {
      setError("");
      const result = await actions.deleteTask(task.id);
      if (!result.ok) {
        // Lỗi API đã có toast của provider; chỉ lỗi trước khi gửi mới hiện tại chỗ.
        if (active() && actionErrorPlacement(result)) setError(result.message);
        return;
      }
      // Không phụ thuộc `active()` (như xoá dự án, T029 · R16).
      notify(`Đã xoá công việc “${task.title}”.`);
      onDeleted();
    });

  return (
    <Modal title="Xoá công việc?" onClose={onClose} dismissible={!pending}>
      <div className="space-y-3 text-sm leading-6">
        <p>
          Công việc <strong className="font-semibold">{task.title}</strong> sẽ bị xoá.
        </p>
        {!isDemo && task.addToCalendar && <p className="text-muted">Sự kiện trên Google Calendar của công việc này cũng sẽ được xoá.</p>}
        <p className="rounded-lg bg-red-50 p-3 font-medium text-red-800">Thao tác này không thể hoàn tác.</p>
        {error && (
          <p role="alert" className="font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={onClose} disabled={pending} className={cx(control, "border border-[#E5DFED] px-4 text-sm disabled:opacity-40")}>
          Hủy
        </button>
        <button type="button" onClick={confirm} disabled={pending} aria-busy={pending} className={cx(dangerButton, "disabled:cursor-wait disabled:opacity-60")}>
          <Trash2 className="h-4 w-4" aria-hidden />
          {pending ? "Đang xoá…" : "Xoá công việc"}
        </button>
      </div>
    </Modal>
  );
}
