import { PageGate } from "@/shared/components/layout/page-gate";
import { SpacesList } from "@/features/spaces/spaces-list";

export default function SpacesPage() {
  return (
    <PageGate>
      <SpacesList />
    </PageGate>
  );
}
