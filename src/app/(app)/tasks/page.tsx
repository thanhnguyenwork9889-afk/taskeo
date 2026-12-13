import { PageGate } from "@/shared/components/layout/page-gate";
import { TasksView } from "@/modules/tasks";

export default function TasksPage() {
  return (
    <PageGate>
      <TasksView />
    </PageGate>
  );
}
