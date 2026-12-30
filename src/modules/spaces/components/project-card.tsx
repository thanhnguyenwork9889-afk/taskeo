import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, FileText, FolderOpen } from "lucide-react";
import { ProjectStatusBadge } from "@/shared/components/ui/badges";
import { percentOf, ProgressBar } from "@/shared/components/ui/progress-bar";
import { formatFullDate } from "@/shared/utils/dates/dates";
import { PROJECT_STATUS_STYLE } from "@/shared/constants/labels";
import type { Project } from "@/shared/types";
import { card, control, cx } from "@/shared/components/ui/styles";
import { descriptionToText } from "@/shared/utils/description-text";

interface ProjectCardProps {
  project: Project;
  taskCount: number;
  doneCount: number;
  /** Số tài liệu đã dựng sẵn: số store ở demo, số Drive ("–" khi chưa có) ở configured. */
  docCount: ReactNode;
}

export function ProjectCard({ project, taskCount, doneCount, docCount }: ProjectCardProps) {
  const percent = percentOf(doneCount, taskCount);
  const accent = PROJECT_STATUS_STYLE[project.status].accent;
  return (
    <Link href={`/projects/${project.id}`} className={cx(control, card, "flex flex-col p-5 hover:border-brand")}>
      <div className="mb-5 flex w-full items-center justify-between gap-2">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft" style={{ color: accent }}>
          <FolderOpen className="h-5 w-5" aria-hidden />
        </span>
        <ProjectStatusBadge status={project.status} />
      </div>
      <h3 className="text-lg font-semibold tracking-tight">{project.name}</h3>
      <p className="mb-6 mt-2 line-clamp-3 min-h-10 text-sm leading-5 text-muted">{descriptionToText(project.description)}</p>
      <div className="mt-auto w-full">
        <div className="mb-2.5 flex items-center justify-between text-xs text-muted">
          <span>
            {doneCount}/{taskCount} công việc
          </span>
          <span className="font-medium" style={{ color: accent }}>
            {percent}%
          </span>
        </div>
        <ProgressBar label={`Tiến độ ${project.name}`} percent={percent} color={accent} />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            {project.dueDate ? formatFullDate(project.dueDate) : "Chưa đặt hạn"}
          </span>
          <span className="flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            {docCount} tài liệu
          </span>
        </div>
      </div>
    </Link>
  );
}
