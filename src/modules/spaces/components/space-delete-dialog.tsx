"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ScopedDocCount } from "@/modules/docs";
import { actionErrorPlacement, spaceDeletionImpact, useWorkspace, useWorkspaceActions } from "@/modules/workspace";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import type { Space } from "@/shared/types/types";
import { usePending } from "@/shared/hooks/use-pending";
import { control, cx, dangerButton } from "@/shared/components/ui/styles";

interface SpaceDeleteDialogProps {
  space: Space;
  onClose: () => void;
  /**
   * `true` ngay trước khi xoá để trang chi tiết render rỗng thay vì notFound() khi không gian biến mất;
   * `false` khi xoá thất bại (không gian vẫn còn, trang hiện lại bình thường).
   */
  onDeletingChange: (deleting: boolean) => void;
}

/** Xác nhận xoá không gian, nêu rõ số dự án / công việc / tài liệu sẽ mất cùng. */
export function SpaceDeleteDialog({ space, onClose, onDeletingChange }: SpaceDeleteDialogProps) {
  const state = useWorkspace();
  const router = useRouter();
  const { notify } = useUI();
  const { isDemo } = useViewer();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  const [error, setError] = useState("");
  const impact = spaceDeletionImpact(state, space.id);

  const confirm = () =>
    void run(async (active) => {
      // Thứ tự quan trọng: bật cờ **trước** khi gọi xoá, đồng bộ trong cùng click. Demo: store đổi
      // ngay trong lời gọi (trước `await` đầu tiên) nên React gộp cờ + store vào một lần render.
      // Configured: provider chờ refetch xong mới trả kết quả, tức không gian đã biến khỏi state
      // trước khi `await` trả về. Cả hai ca, lần render thấy không gian mất cũng thấy cờ → không
      // gọi notFound(). Chỉ rời trang sau khi xoá thành công; lỗi thì tắt cờ, hộp thoại còn mở
      // (provider đã `notify` câu lỗi của API).
      setError("");
      onDeletingChange(true);
      const result = await actions.deleteSpace(space.id);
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
      router.replace("/spaces");
      notify(`Đã xoá không gian “${space.name}”.`);
    });

  return (
    <Modal title="Xoá không gian?" onClose={onClose} dismissible={!pending}>
      <div className="space-y-3 text-sm leading-6">
        <p>
          Không gian <strong className="font-semibold">{space.name}</strong> sẽ bị xoá cùng toàn bộ nội dung bên trong:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{impact.projects} dự án</li>
          <li>{impact.tasks} công việc</li>
          <li>
            <ScopedDocCount scope={{ kind: "space", spaceId: space.id }} demo={impact.files} /> tài liệu
          </li>
        </ul>
        {/* T036: xoá ở configured giữ thư mục Drive (server đổi tên + gỡ appProperties); demo không có Drive. */}
        {!isDemo && (
          <>
            <p className="text-muted">
              Thư mục Google Drive của không gian được giữ lại và đổi tên thành “{space.name} (đã xoá khỏi Taskeo)”.
            </p>
            <p className="text-muted">Tài liệu vẫn nằm trong thư mục Drive đó, không bị xoá khỏi Drive.</p>
          </>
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
          {pending ? "Đang xoá…" : "Xoá vĩnh viễn"}
        </button>
      </div>
    </Modal>
  );
}
