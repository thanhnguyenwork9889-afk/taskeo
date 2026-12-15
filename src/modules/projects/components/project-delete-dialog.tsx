"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ScopedDocCount } from "@/modules/docs";
import { actionErrorPlacement, projectDeletionImpact, useWorkspace, useWorkspaceActions } from "@/modules/workspace";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import type { Project } from "@/shared/types/types";
import { usePending } from "@/shared/hooks/use-pending";
import { control, cx, dangerButton } from "@/shared/components/ui/styles";

interface ProjectDeleteDialogProps {
  project: Project;
  onClose: () => void;
  /**
   * `true` ngay trước khi xoá để trang chi tiết render rỗng thay vì notFound() khi dự án biến mất;
   * `false` khi xoá thất bại (dự án vẫn còn, trang hiện lại bình thường).
   */
  onDeletingChange: (deleting: boolean) => void;
}

/** Xác nhận xoá dự án, nêu số công việc / tài liệu sẽ chuyển về không gian (không bị xoá). */
export function ProjectDeleteDialog({ project, onClose, onDeletingChange }: ProjectDeleteDialogProps) {
  const state = useWorkspace();
  const router = useRouter();
  const { notify } = useUI();
  const { isDemo } = useViewer();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  const [error, setError] = useState("");
  const impact = projectDeletionImpact(state, project.id);

  const confirm = () =>
    void run(async (active) => {
      // Cùng thứ tự với SpaceDeleteDialog: bật cờ trước khi gọi xoá (dự án có thể biến khỏi state
      // trước khi `await` trả về), chỉ rời trang khi thành công, lỗi thì tắt cờ và giữ hộp thoại.
      setError("");
      onDeletingChange(true);
      const result = await actions.deleteProject(project.id);
      if (!result.ok) {
        // Hộp thoại đã unmount (người dùng rời trang) thì không đổi cờ, không ghi lỗi vào state cũ.
        if (!active()) return;
        onDeletingChange(false);
        // Lỗi API đã có toast của provider; chỉ lỗi trước khi gửi (không thấy bản ghi) hiện tại chỗ.
        if (actionErrorPlacement(result)) setError(result.message);
        return;
      }
      // Thành công: điều hướng + toast **không** phụ thuộc `active()` (T029 · R16). Thực thể biến khỏi
      // state trước khi `await` trả về nên trang chi tiết (`deleting` bật) đã unmount hộp thoại;
      // `router` / `notify` lấy từ hook trước `await` nên gọi sau unmount vẫn đúng.
      router.replace(`/spaces/${project.spaceId}`);
      notify(`Đã xoá dự án “${project.name}”.`);
    });

  return (
    <Modal title="Xoá dự án?" onClose={onClose} dismissible={!pending}>
      <div className="space-y-3 text-sm leading-6">
        <p>
          Dự án <strong className="font-semibold">{project.name}</strong> sẽ bị xoá. Nội dung bên trong không bị xoá mà chuyển về không gian:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{impact.tasks} công việc</li>
          <li>
            <ScopedDocCount scope={{ kind: "project", projectId: project.id }} demo={impact.files} /> tài liệu
          </li>
        </ul>
        {/* T036: xoá ở configured giữ thư mục Drive (server đổi tên + gỡ appProperties); demo không có Drive. */}
        {!isDemo && (
          <p className="text-muted">
            Tài liệu trong thư mục dự án sẽ được chuyển về thư mục Drive của không gian nếu có thể (tối đa 200 tài liệu); thư mục dự án được giữ lại và đổi tên thành “
            {project.name} (đã xoá khỏi Taskeo)”.
          </p>
        )}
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
          {pending ? "Đang xoá…" : "Xoá dự án"}
        </button>
      </div>
    </Modal>
  );
}
