import type { Metadata } from "next";
import { PageGate } from "@/shared/components/layout/page-gate";
import { RequestTimeMarker } from "@/shared/components/layout/request-time-marker";
import { docsPageTitle, parseDocKindParam } from "@/features/docs/docs-params";
import { DocsView } from "@/features/docs/docs-view";

/**
 * Tiền tố tiêu đề ("Soạn thảo", "Bảng tính"…) nằm ở đây vì chỉ trang này biết `?type=`; phần
 * đuôi "· Taskeo" nằm ở `title.template` của root layout, vì template chỉ áp cho segment con.
 * Dùng `parseDocKindParam` chung với docs-view.tsx để `<title>` không lệch `<h1>` (vd. `?type=`
 * lặp nhiều lần: server thấy mảng, client chỉ thấy giá trị đầu — cả hai cùng coi là không lọc).
 *
 * `searchParams` là dữ liệu lúc chạy, nên `cacheComponents` đòi app khai tường minh rằng việc đó
 * là cố ý: `<RequestTimeMarker />` ở trang dưới, đặt cạnh `<PageGate>` chứ không lồng bên trong
 * (xem src/shared/components/layout/request-time-marker.tsx).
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
