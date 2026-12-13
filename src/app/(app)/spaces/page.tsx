import { PageGate } from "@/shared/components/layout/page-gate";
import { SpacesList } from "@/modules/spaces";

export default function SpacesPage() {
  return (
    <PageGate>
      <SpacesList />
    </PageGate>
  );
}
