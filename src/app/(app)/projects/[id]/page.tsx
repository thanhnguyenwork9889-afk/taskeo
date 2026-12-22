import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { PageGate } from "@/shared/components/layout/page-gate";
import { ProjectDetail } from "@/modules/projects";

export const metadata: Metadata = { title: PAGE_TITLE.project };

// id được đọc ở client (useParams) vì dữ liệu nằm phía client.

export default function ProjectPage() {
  return (
    <PageGate>
      <ProjectDetail />
    </PageGate>
  );
}
