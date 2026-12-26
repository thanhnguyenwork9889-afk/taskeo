import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { PageGate } from "@/shared/components/layout/page-gate";
import { SpacesList } from "@/modules/spaces";

export const metadata: Metadata = { title: PAGE_TITLE.spaces };

export default function SpacesPage() {
  return (
    <PageGate>
      <SpacesList />
    </PageGate>
  );
}
