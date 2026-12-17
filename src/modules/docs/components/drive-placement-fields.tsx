"use client";

import { cx, field } from "@/shared/components/ui/styles";
import type { NamedOption } from "../services/create-doc-api";
import type { DrivePlacement } from "../hooks/use-drive-placement";

// Ô chọn không gian / dự án dùng chung cho hộp thoại tạo tài liệu (T017) và gắn file từ Drive (T018).
// State nằm ở `use-drive-placement.ts`.

/** Khung căn giữa cho trạng thái trước khi có form (chưa có không gian). */
export const placementStatusClass = "flex flex-col items-center px-2 py-6 text-center";

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

interface DrivePlacementFieldsProps {
  spaces: readonly NamedOption[];
  placement: DrivePlacement;
  disabled: boolean;
}

/** Ô Không gian + ô Dự án nối sẵn với `useDrivePlacement`. */
export function DrivePlacementFields({ spaces, placement, disabled }: DrivePlacementFieldsProps) {
  return (
    <>
      <SpaceSelect spaces={spaces} value={placement.spaceId} onChange={placement.changeSpace} disabled={disabled} />
      <ProjectSelect projects={placement.projects} value={placement.projectId} onChange={placement.setProjectId} disabled={disabled} />
    </>
  );
}

interface SpaceSelectProps extends SelectProps {
  spaces: readonly NamedOption[];
}

function SpaceSelect({ spaces, value, onChange, disabled }: SpaceSelectProps) {
  return (
    <label className="block text-sm font-medium">
      Không gian
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={cx(field, "mt-2 disabled:opacity-60")}>
        {spaces.map((space) => (
          <option key={space.id} value={space.id}>
            {space.name}
          </option>
        ))}
      </select>
    </label>
  );
}

interface ProjectSelectProps extends SelectProps {
  projects: readonly NamedOption[];
}

function ProjectSelect({ projects, value, onChange, disabled }: ProjectSelectProps) {
  return (
    <label className="block text-sm font-medium">
      Dự án
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={cx(field, "mt-2 disabled:opacity-60")}>
        <option value="">Không gắn dự án</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}
