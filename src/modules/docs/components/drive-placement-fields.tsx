"use client";

import { RotateCw } from "lucide-react";
import { cx, field } from "@/shared/components/ui/styles";
import type { NamedOption } from "@/shared/types/types";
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
      <LostNotice placement={placement} disabled={disabled} />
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

const noticeClass = "rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900";

/** Vùng `role="status"` luôn có mặt để trình đọc màn hình đọc được nội dung mới; rỗng thì không chiếm chỗ. */
function LostNotice({ placement, disabled }: { placement: DrivePlacement; disabled: boolean }) {
  const { lost, spaceId, acceptFallback } = placement;
  const moved = spaceId !== "";
  return (
    <div role="status" className="empty:!m-0">
      {lost && (
        <div className={cx(noticeClass, "flex items-center justify-between gap-3")}>
          <span>{lostMessage(lost, moved)}</span>
          {moved && (
            <button type="button" onClick={acceptFallback} disabled={disabled} className="shrink-0 font-medium underline disabled:opacity-60">
              Đã hiểu
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function lostMessage(lost: "space" | "project", moved: boolean): string {
  if (lost === "project") return "Dự án đã chọn không còn tồn tại. Ô Dự án đang để “Không gắn dự án”, hãy kiểm tra trước khi tiếp tục.";
  const gone = "Không gian đã chọn không còn tồn tại.";
  return moved ? `${gone} Đã chuyển sang không gian khác, hãy kiểm tra trước khi tiếp tục.` : gone;
}

interface RefreshErrorProps {
  retrying: boolean;
  retry: () => void;
}

/** Tải lại không gian / dự án lỗi: vẫn dùng được danh sách cũ, kèm nút thử lại. */
export function PlacementRefreshError({ retrying, retry }: RefreshErrorProps) {
  return (
    <div role="alert" className={cx(noticeClass, "mb-5 flex items-center justify-between gap-3")}>
      <span>Không làm mới được danh sách không gian / dự án. Đang hiện danh sách cũ.</span>
      <button type="button" onClick={retry} disabled={retrying} className="inline-flex shrink-0 items-center gap-1 font-medium underline disabled:cursor-wait disabled:opacity-60">
        <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
        {retrying ? "Đang thử lại…" : "Thử lại"}
      </button>
    </div>
  );
}
