"use client";

import { Suspense } from "react";
import { useDescriptionImages } from "@/modules/docs";
import { useWorkspaceActions } from "@/modules/workspace";
import { RichTextField, RichTextSkeleton } from "@/shared/components/editor/rich-text-field";
import { TASK_DESCRIPTION_MAX } from "@/shared/schemas";
import type { Task } from "@/shared/types";
import { draftKey } from "@/shared/utils/text-drafts";
import type { TextSaveResult } from "@/shared/utils/text-save";

interface TaskDescriptionProps {
  task: Task;
  save: (description: string) => Promise<TextSaveResult>;
}

export function TaskDescription(props: TaskDescriptionProps) {
  return (
    <Suspense fallback={<RichTextSkeleton />}>
      <DescriptionField {...props} />
    </Suspense>
  );
}

function DescriptionField({ task, save }: TaskDescriptionProps) {
  const { readDescription } = useWorkspaceActions();
  const images = useDescriptionImages({ taskId: task.id });
  return (
    <RichTextField
      label="Mô tả"
      draftKey={draftKey("task", task.id, "description")}
      value={task.description}
      maxLength={TASK_DESCRIPTION_MAX}
      placeholder="Thêm ghi chú, ý tưởng hoặc yêu cầu..."
      images={images}
      latest={() => readDescription("task", task.id)}
      save={save}
    />
  );
}
