"use client";

import { Suspense } from "react";
import { useDescriptionImages } from "@/modules/docs";
import { useWorkspaceActions } from "@/modules/workspace";
import { RichTextField, RichTextSkeleton } from "@/shared/components/editor/rich-text-field";
import { card, cx } from "@/shared/components/ui/styles";
import { PROJECT_DESCRIPTION_MAX } from "@/shared/schemas";
import type { Project } from "@/shared/types";
import { draftKey } from "@/shared/utils/text-drafts";

/** Khối "Mô tả" của trang dự án, sửa tại chỗ. */
export function ProjectDescription({ project }: { project: Project }) {
  return (
    <section className={cx(card, "px-5 pb-5 pt-4")}>
      <h2 className="mb-4 text-lg font-semibold">Mô tả</h2>
      <Suspense fallback={<RichTextSkeleton />}>
        {/* `key`: chuyển sang dự án khác thì ô làm lại từ đầu, không mang chữ đang gõ theo. */}
        <DescriptionField key={project.id} project={project} />
      </Suspense>
    </section>
  );
}

function DescriptionField({ project }: { project: Project }) {
  const { updateProject, readDescription } = useWorkspaceActions();
  const images = useDescriptionImages({ projectId: project.id });
  return (
    <RichTextField
      label="Mô tả"
      draftKey={draftKey("project", project.id, "description")}
      value={project.description}
      maxLength={PROJECT_DESCRIPTION_MAX}
      placeholder="Mục tiêu, liên kết và hình cần tham khảo..."
      images={images}
      latest={() => readDescription("project", project.id)}
      save={(description) => updateProject(project.id, { description })}
    />
  );
}
