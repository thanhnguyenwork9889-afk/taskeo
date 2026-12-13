import { PageGate } from "@/shared/components/layout/page-gate";
import { SpaceDetail } from "@/features/spaces/space-detail";

// id được đọc ở client (useParams) vì dữ liệu nằm phía client.
export default function SpacePage() {
  return (
    <PageGate>
      <SpaceDetail />
    </PageGate>
  );
}
