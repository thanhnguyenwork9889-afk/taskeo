"use client";

import { useState, type FormEvent } from "react";
import {
  actionErrorPlacement,
  projectNameExists,
  type ProjectChanges,
  WORKSPACE_ACTION_MESSAGE,
  useWorkspace,
  useWorkspaceActions,
} from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import type { Project, WorkspaceState } from "@/shared/types/types";
import { PROJECT_DESCRIPTION_MAX, PROJECT_NAME_MAX, updateProjectInputSchema } from "@/shared/schemas/validation";
import { usePending } from "@/shared/hooks/use-pending";
import { control, cx, field, primaryButton } from "@/shared/components/ui/styles";

type FieldErrors = Partial<Record<"name" | "description" | "form", string>>;

interface Draft {
  name: string;
  description: string;
}

/** Tên luôn có để kiểm bắt buộc; mô tả chỉ có khi khác bản lúc mở hộp thoại. */
function changesFrom(project: Project, draft: Draft): ProjectChanges {
  const changes: ProjectChanges = { name: draft.name };
  if (draft.description.trim() !== project.description) changes.description = draft.description;
  return changes;
}

/** Hợp lệ thì bỏ tên nếu không đổi: PATCH chỉ mang trường người dùng đã sửa. */
function validate(state: WorkspaceState, project: Project, changes: ProjectChanges): { data: ProjectChanges } | { errors: FieldErrors } {
  const parsed = updateProjectInputSchema.safeParse(changes);
  if (!parsed.success) {
    const errors: FieldErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "name" || issue.path[0] === "description" ? issue.path[0] : "form";
      errors[key] ??= issue.message;
    }
    return { errors };
  }
  const { name, ...rest } = parsed.data;
  if (name === undefined || name === project.name) return { data: rest };
  if (projectNameExists(state, project.spaceId, name, project.id)) return { errors: { name: WORKSPACE_ACTION_MESSAGE.duplicateProject } };
  return { data: { name, ...rest } };
}

/** Bản nháp, lỗi và thao tác lưu của hộp thoại sửa dự án. */
function useProjectEdit(project: Project, onClose: () => void) {
  const state = useWorkspace();
  const { notify } = useUI();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  // So với bản lúc mở: dữ liệu có thể tự tải lại khi hộp thoại đang mở, so với bản mới sẽ ghi đè trường không sửa (T132).
  const [opened] = useState(project);
  const [draft, setDraft] = useState<Draft>({ name: project.name, description: project.description });
  const [errors, setErrors] = useState<FieldErrors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const result = validate(state, opened, changesFrom(opened, draft));
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    // Lỗi API: provider đã `notify`; 409 trùng tên gắn thêm vào ô Tên (`actionErrorPlacement`).
    // Hộp thoại giữ nguyên để sửa rồi lưu lại. Kết quả về sau khi đã unmount → không làm gì.
    void run(async (active) => {
      const saved = await actions.updateProject(project.id, result.data);
      if (!active()) return;
      if (!saved.ok) {
        const placement = actionErrorPlacement(saved);
        if (placement) setErrors({ [placement]: saved.message });
        return;
      }
      notify("Đã lưu thay đổi dự án.");
      onClose();
    });
  };

  const edit = (next: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setErrors({});
  };

  return { draft, errors, pending, edit, submit };
}

/** Sửa tên và mô tả của dự án. */
export function ProjectEditDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { draft, errors, pending, edit, submit } = useProjectEdit(project, onClose);

  return (
    <Modal title="Sửa dự án" onClose={onClose} dismissible={!pending}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <NameField value={draft.name} error={errors.name} onChange={(name) => edit({ name })} />
        <DescriptionField value={draft.description} error={errors.description} onChange={(description) => edit({ description })} />
        {errors.form && (
          <p role="alert" className="text-sm text-red-700">
            {errors.form}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={pending} className={cx(control, "border border-[#E5DFED] px-4 text-sm disabled:opacity-40")}>
            Hủy
          </button>
          <button type="submit" disabled={pending} aria-busy={pending} className={cx(primaryButton, "disabled:cursor-wait disabled:opacity-60")}>
            {pending ? "Đang lưu…" : "Lưu"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface FieldProps {
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

function NameField({ value, error, onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor="project-edit-name" className="block text-sm font-medium">
        Tên dự án <span aria-hidden className="text-red-700">*</span>
      </label>
      <input
        id="project-edit-name"
        required
        maxLength={PROJECT_NAME_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "project-edit-name-error" : undefined}
        className={cx(field, "mt-2")}
      />
      {error && (
        <p id="project-edit-name-error" role="alert" className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function DescriptionField({ value, error, onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor="project-edit-description" className="block text-sm font-medium">
        Mô tả
      </label>
      <textarea
        id="project-edit-description"
        rows={3}
        maxLength={PROJECT_DESCRIPTION_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={cx("project-edit-description-count", error && "project-edit-description-error")}
        className={cx(field, "mt-2 py-2")}
      />
      <p id="project-edit-description-count" className="mt-1 text-right text-xs text-muted">
        {value.trim().length}/{PROJECT_DESCRIPTION_MAX}
      </p>
      {error && (
        <p id="project-edit-description-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
