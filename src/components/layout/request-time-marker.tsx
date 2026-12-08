import { Suspense } from "react";
import { connection } from "next/server";

async function Connection(): Promise<null> {
  await connection();
  return null;
}

/**
 * Marker "trang này có nội dung theo từng request" (mẫu trong node_modules/next/dist/docs/
 * 01-app/03-api-reference/04-functions/generate-metadata.md, mục "With Cache Components").
 *
 * Trang có `generateMetadata` đọc `searchParams` (/docs `?type=`, /calendar `?view=&date=`) phải
 * khai tường minh rằng phần chạy theo request là cố ý, nếu không `cacheComponents` báo
 * `blocking-prerender-metadata-runtime`. Render marker **cạnh** `<PageGate>`, không lồng bên trong:
 * lúc prerender shell còn ở khung chờ, `PageGate` không render con của nó, nên marker bên trong sẽ
 * không bao giờ được Next thấy.
 *
 * Server component, không render gì; `<Suspense>` giữ cho static shell vẫn prerender như trước.
 */
export function RequestTimeMarker() {
  return (
    <Suspense fallback={null}>
      <Connection />
    </Suspense>
  );
}
