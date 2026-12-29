import type { Metadata } from "next";
import { PageGate } from "@/shared/components/layout/page-gate";
import { RequestTimeMarker } from "@/shared/components/layout/request-time-marker";
import { docsPageTitle, parseDocKindParam, DocsView } from "@/modules/docs";

/**
 * Tiền tố tiêu đề ("Soạn thảo", "Bảng tính"…) nằm ở đây vì chỉ trang này biết `?type=`; phần đuôi "· Zest Desk"
 * nằm ở `title.template` của root layout, vì template chỉ áp cho segment con.
 */
export async function generateMetadata({ searchParams }: PageProps<"/docs">): Promise<Metadata> {
  const kind = parseDocKindParam((await searchParams).type);
  return { title: docsPageTitle(kind) };
}

export default function DocsPage() {
  return (
    <>
      <PageGate>
        <DocsView />
      </PageGate>
      <RequestTimeMarker />
    </>
  );
}
