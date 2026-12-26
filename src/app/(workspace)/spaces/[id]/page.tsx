import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { PageGate } from "@/shared/components/layout/page-gate";
import { SpaceDetail } from "@/modules/spaces";

export const metadata: Metadata = { title: PAGE_TITLE.space };

// id được đọc ở client (useParams) vì dữ liệu nằm phía client.

export default function SpacePage() {
  return (
    <PageGate>
      <SpaceDetail />
    </PageGate>
  );
}
