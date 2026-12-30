"use client";

import { useState, type FormEvent } from "react";
import {
  actionErrorPlacement,
  projectNameExists,
  WORKSPACE_ACTION_MESSAGE,
  useWorkspace,
  useWorkspaceActions,
} from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import type { Project, WorkspaceState } from "@/shared/types";
import { PROJECT_NAME_MAX, updateProjectInputSchema } from "@/shared/schemas";
import { usePending } from "@/shared/hooks/use-pending";
import { control, cx, field, primaryButton } from "@/shared/components/ui/styles";

type FieldErrors = Partial<Record<"name" | "form", string>>;

/** Hợp lệ thì trả tên đã chuẩn hoá. */
function validate(state: WorkspaceState, project: Project, input: string): { name: string } | { errors: FieldErrors } {
  const parsed = updateProjectInputSchema.safeParse({ name: input });
  if (!parsed.success) return { errors: { name: parsed.error.issues[0].message } };
  const name = parsed.data.name ?? project.name;
  if (projectNameExists(state, project.spaceId, name, project.id)) return { errors: { name: WORKSPACE_ACTION_MESSAGE.duplicateProject } };
  return { name };
}

/** Tên đang gõ, lỗi và thao tác lưu của hộp thoại sửa dự án. */
function useProjectEdit(project: Project, onClose: () => void) {
  const state = useWorkspace();
  const { notify } = useUI();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  const [opened] = useState(project);
  const [name, setName] = useState(project.name);
  const [errors, setErrors] = useState<FieldErrors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const result = validate(state, opened, name);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    if (result.name === opened.name) {
      onClose();
      return;
    }
    // Lỗi API: provider đã `notify`; 409 trùng tên gắn thêm vào ô Tên (`actionErrorPlacement`).
    void run(async (active) => {
      const saved = await actions.updateProject(project.id, { name: result.name });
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

  const edit = (next: string) => {
    setName(next);
    setErrors({});
  };

  return { name, errors, pending, edit, submit };
}

/** Đổi tên dự án; mô tả sửa ngay trên trang. */
export function ProjectEditDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { name, errors, pending, edit, submit } = useProjectEdit(project, onClose);

  return (
    <Modal title="Sửa dự án" onClose={onClose} dismissible={!pending}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <NameField value={name} error={errors.name} onChange={edit} />
        {errors.form && (
          <p role="alert" className="text-sm text-red-700">
            {errors.form}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={pending} className={cx(control, "border border-line-strong px-4 text-sm disabled:opacity-40")}>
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
