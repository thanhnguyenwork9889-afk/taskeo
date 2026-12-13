import { PageGate } from "@/shared/components/layout/page-gate";
import { DashboardView } from "@/modules/dashboard";

export default function OverviewPage() {
  return (
    <PageGate>
      <DashboardView />
    </PageGate>
  );
}
