import { PageGate } from "@/shared/components/layout/page-gate";
import { ProjectDetail } from "@/modules/projects";

// id được đọc ở client (useParams) vì dữ liệu nằm phía client.
export default function ProjectPage() {
  return (
    <PageGate>
      <ProjectDetail />
    </PageGate>
  );
}
