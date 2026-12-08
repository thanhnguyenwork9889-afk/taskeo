import { PageGate } from "@/components/layout/page-gate";
import { ProjectDetail } from "@/features/projects/project-detail";

// id được đọc ở client (useParams) vì dữ liệu nằm phía client.
export default function ProjectPage() {
  return (
    <PageGate>
      <ProjectDetail />
    </PageGate>
  );
}
