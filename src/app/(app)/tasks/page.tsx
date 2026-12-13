import { PageGate } from "@/shared/components/layout/page-gate";
import { TasksView } from "@/features/tasks/tasks-view";

export default function TasksPage() {
  return (
    <PageGate>
      <TasksView />
    </PageGate>
  );
}
