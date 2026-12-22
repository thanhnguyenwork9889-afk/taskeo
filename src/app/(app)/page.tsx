import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { PageGate } from "@/shared/components/layout/page-gate";
import { DashboardView } from "@/modules/dashboard";

export const metadata: Metadata = { title: PAGE_TITLE.overview };

export default function OverviewPage() {
  return (
    <PageGate>
      <DashboardView />
    </PageGate>
  );
}
