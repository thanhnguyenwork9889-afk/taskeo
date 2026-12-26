import { Suspense } from "react";
import { connection } from "next/server";

async function Connection(): Promise<null> {
  await connection();
  return null;
}

/**
 * Marker "trang này có nội dung theo từng request" (mẫu trong node_modules/next/dist/docs/
 * 01-app/03-api-reference/04-functions/generate-metadata.md, mục "With Cache Components").
 */
export function RequestTimeMarker() {
  return (
    <Suspense fallback={null}>
      <Connection />
    </Suspense>
  );
}
