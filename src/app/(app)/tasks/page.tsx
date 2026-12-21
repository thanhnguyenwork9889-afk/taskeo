import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { PageGate } from "@/shared/components/layout/page-gate";
import { TasksView } from "@/modules/tasks";

export const metadata: Metadata = { title: PAGE_TITLE.tasks };

export default function TasksPage() {
  return (
    <PageGate>
      <TasksView />
    </PageGate>
  );
}
