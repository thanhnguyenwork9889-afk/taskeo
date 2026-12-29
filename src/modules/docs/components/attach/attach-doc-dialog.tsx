"use client";

import type { FormEvent } from "react";
import { HardDrive } from "lucide-react";
import { Modal } from "@/shared/components/ui/modal";
import { control, cx, primaryButton } from "@/shared/components/ui/styles";
import {
  attachButtonLabel,
  attachDialogState,
  canDismissAttach,
  isAttachBusy,
  type AttachDialogState,
  type AttachPhase,
} from "../../services/attach/attach-doc-state";
import { DriveConnectPrompt } from "@/modules/auth";
import { DrivePlacementFields, PlacementRefreshError } from "../create/drive-placement-fields";
import { NoSpacesNotice } from "@/shared/components/layout/no-spaces-notice";
import { useViewer, type CreateRequest } from "@/shared/components/layout/ui-context";
import { useAttachDoc, type AttachTarget } from "../../hooks/attach/use-attach-doc";
import { useDrivePlacement } from "../../hooks/create/use-drive-placement";
import { useKeepForm } from "@/shared/hooks/use-keep-form";
import { usePlacementData } from "../../hooks/create/use-placement-data";
import type { NamedOption, Project } from "@/shared/types";

// Hộp thoại "Gắn file từ Drive": chọn không gian / dự án từ workspace, mở Google Picker, tạo lối tắt Drive
// tới file đã chọn. Component gọi `useViewer()` → phải nằm trong <Suspense>.

type AttachRequest = Extract<CreateRequest, { kind: "attach" }>;

const TITLE = "Gắn file từ Drive";
const cancelClass = cx(control, "border border-line-strong px-4 text-sm disabled:cursor-not-allowed disabled:opacity-60");

interface DriveAttachDocDialogProps {
  request: AttachRequest;
  onClose: () => void;
}

export function DriveAttachDocDialog({ request, onClose }: DriveAttachDocDialogProps) {
  const { driveConnected } = useViewer();
  const { spaces, projects, refresh } = usePlacementData({ enabled: driveConnected });
  const state = attachDialogState({ driveConnected, spaceCount: spaces.length });
  const { phase, error, choose, cancel } = useAttachDoc({ onDone: onClose });
  const dismissible = canDismissAttach(phase);
  const formShown = useKeepForm(state === "ready");
  const view = state === "no_spaces" && formShown ? "ready" : state;
  const close = () => {
    if (!dismissible) return;
    cancel();
    onClose();
  };

  return (
    <Modal title={TITLE} onClose={close} dismissible={dismissible}>
      {view !== "connect" && refresh.failed && <PlacementRefreshError {...refresh} />}
      {view === "ready" ? (
        <AttachForm request={request} spaces={spaces} projects={projects} phase={phase} error={error} onChoose={choose} onCancel={close} />
      ) : (
        <DialogStatus state={view} onClose={close} />
      )}
    </Modal>
  );
}

interface DialogStatusProps {
  state: Exclude<AttachDialogState, "ready">;
  onClose: () => void;
}

/** Trước khi có form: mời kết nối Drive (không tải lại dữ liệu), chưa có không gian. */
function DialogStatus({ state, onClose }: DialogStatusProps) {
  if (state === "connect") {
    return (
      <DriveConnectPrompt
        title="Kết nối Google Drive để gắn file"
        description="Zest Desk cần quyền Google Drive để tạo lối tắt tới file bạn chọn trong thư mục của Zest Desk. Zest Desk chỉ xin quyền với các file do Zest Desk tạo hoặc bạn mở bằng Zest Desk."
      />
    );
  }
  return (
    <NoSpacesNotice
      description="File được gắn vào thư mục Drive của một không gian. Hãy tạo không gian trước, rồi quay lại gắn file."
      onClose={onClose}
    />
  );
}

interface AttachFormProps {
  request: AttachRequest;
  spaces: readonly NamedOption[];
  projects: readonly Project[];
  phase: AttachPhase;
  error: string | null;
  onChoose: (target: AttachTarget) => void;
  /** Hủy: bản có kiểm `canDismissAttach`. */
  onCancel: () => void;
}

function AttachForm({ request, spaces, projects, phase, error, onChoose, onCancel }: AttachFormProps) {
  const placement = useDrivePlacement(request, spaces, projects);
  const busy = isAttachBusy(phase);
  const blocked = !placement.spaceId;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || blocked) return;
    onChoose({ spaceId: placement.spaceId, projectId: placement.projectId });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <DrivePlacementFields spaces={spaces} placement={placement} disabled={busy} />
      <p className="text-xs leading-5 text-muted">
        Zest Desk tạo một lối tắt tới file trong thư mục của dự án (hoặc không gian) trên Google Drive. File gốc giữ nguyên
        chỗ cũ, Zest Desk không đổi quyền chia sẻ.
      </p>
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-800">
          {error}
        </p>
      )}
      <FormActions phase={phase} blocked={blocked} onCancel={onCancel} />
    </form>
  );
}

interface FormActionsProps {
  phase: AttachPhase;
  /** Chưa có không gian: không cho mở Picker. */
  blocked: boolean;
  onCancel: () => void;
}

function FormActions({ phase, blocked, onCancel }: FormActionsProps) {
  const busy = isAttachBusy(phase);
  return (
    <div className="flex justify-end gap-3">
      <button type="button" onClick={onCancel} disabled={!canDismissAttach(phase)} className={cancelClass}>
        Hủy
      </button>
      <button
        type="submit"
        disabled={busy || blocked}
        aria-busy={busy}
        className={cx(primaryButton, "disabled:opacity-60", busy ? "disabled:cursor-wait" : "disabled:cursor-not-allowed")}
      >
        <HardDrive className="h-4 w-4" aria-hidden />
        {attachButtonLabel(phase)}
      </button>
    </div>
  );
}
