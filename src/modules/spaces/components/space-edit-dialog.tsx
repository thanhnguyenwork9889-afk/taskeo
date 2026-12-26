"use client";

import { useState, type FormEvent } from "react";
import { actionErrorPlacement, type SpaceChanges, useWorkspaceActions } from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { Modal } from "@/shared/components/ui/modal";
import { SpaceStylePicker, type SpaceStyle } from "@/shared/components/ui/space-style-picker";
import type { Space } from "@/shared/types/types";
import { SPACE_DESCRIPTION_MAX, SPACE_NAME_MAX, updateSpaceInputSchema } from "@/shared/schemas/validation";
import { usePending } from "@/shared/hooks/use-pending";
import { control, cx, field, primaryButton } from "@/shared/components/ui/styles";

type FieldErrors = Partial<Record<"name" | "description" | "form", string>>;

interface Draft extends SpaceStyle {
  name: string;
  description: string;
}

/** Tên luôn có để kiểm bắt buộc; các trường khác chỉ có khi khác bản lúc mở hộp thoại. */
function changesFrom(space: Space, draft: Draft): SpaceChanges {
  const changes: SpaceChanges = { name: draft.name };
  if (draft.description.trim() !== space.description) changes.description = draft.description;
  if (draft.color !== space.color) changes.color = draft.color;
  if (draft.icon !== space.icon) changes.icon = draft.icon;
  return changes;
}

/** Hợp lệ thì bỏ tên nếu không đổi: PATCH chỉ mang trường người dùng đã sửa. */
function validate(opened: Space, changes: SpaceChanges): { data: SpaceChanges } | { errors: FieldErrors } {
  const parsed = updateSpaceInputSchema.safeParse(changes);
  if (parsed.success) {
    const { name, ...rest } = parsed.data;
    return { data: name === opened.name ? rest : parsed.data };
  }
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] === "name" || issue.path[0] === "description" ? issue.path[0] : "form";
    errors[key] ??= issue.message;
  }
  return { errors };
}

/** Bản nháp, lỗi và thao tác lưu của hộp thoại sửa không gian. */
function useSpaceEdit(space: Space, onClose: () => void) {
  const { notify } = useUI();
  const actions = useWorkspaceActions();
  const { pending, run } = usePending();
  // So với bản lúc mở: dữ liệu có thể tự tải lại khi hộp thoại đang mở, so với bản mới sẽ ghi đè trường không sửa (T132).
  const [opened] = useState(space);
  const [draft, setDraft] = useState<Draft>({ name: space.name, description: space.description, color: space.color, icon: space.icon });
  const [errors, setErrors] = useState<FieldErrors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const result = validate(opened, changesFrom(opened, draft));
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    // Lỗi API: provider đã `notify` (409 gắn thêm vào ô Tên, `actionErrorPlacement`); hộp thoại giữ
    // nguyên để sửa rồi lưu lại. Kết quả về sau khi đã unmount → không làm gì.
    void run(async (active) => {
      const saved = await actions.updateSpace(space.id, result.data);
      if (!active()) return;
      if (!saved.ok) {
        const placement = actionErrorPlacement(saved);
        if (placement) setErrors({ [placement]: saved.message });
        return;
      }
      notify("Đã lưu thay đổi không gian.");
      onClose();
    });
  };

  const edit = (next: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setErrors({});
  };

  return { draft, errors, pending, edit, submit };
}

/** Sửa tên, mô tả, màu, biểu tượng của không gian. */
export function SpaceEditDialog({ space, onClose }: { space: Space; onClose: () => void }) {
  const { draft, errors, pending, edit, submit } = useSpaceEdit(space, onClose);

  return (
    <Modal title="Sửa không gian" onClose={onClose} size="lg" dismissible={!pending}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <NameField value={draft.name} error={errors.name} onChange={(name) => edit({ name })} />
        <DescriptionField value={draft.description} error={errors.description} onChange={(description) => edit({ description })} />
        <SpaceStylePicker color={draft.color} icon={draft.icon} onChange={(style) => edit(style)} />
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
      <label htmlFor="space-edit-name" className="block text-sm font-medium">
        Tên không gian <span aria-hidden className="text-red-700">*</span>
      </label>
      <input
        id="space-edit-name"
        required
        maxLength={SPACE_NAME_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "space-edit-name-error" : undefined}
        className={cx(field, "mt-2")}
      />
      {error && (
        <p id="space-edit-name-error" role="alert" className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function DescriptionField({ value, error, onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor="space-edit-description" className="block text-sm font-medium">
        Mô tả
      </label>
      <textarea
        id="space-edit-description"
        rows={3}
        maxLength={SPACE_DESCRIPTION_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={cx("space-edit-description-count", error && "space-edit-description-error")}
        className={cx(field, "mt-2 py-2")}
      />
      <p id="space-edit-description-count" className="mt-1 text-right text-xs text-muted">
        {value.trim().length}/{SPACE_DESCRIPTION_MAX}
      </p>
      {error && (
        <p id="space-edit-description-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
