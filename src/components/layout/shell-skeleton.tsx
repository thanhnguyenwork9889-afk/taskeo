import type { ReactNode } from "react";
import { PageLoading } from "./page-gate";

/**
 * Khung chờ của app shell: khi chưa có mốc giờ phiên (render phía server / hydrate), khi đang chờ
 * `viewerPromise` (prerender treo ở đây), khi store demo chưa nạp, khi API workspace đang tải lần đầu
 * hoặc đang chuyển về `/login` (T029 · P5).
 *
 * Có `children` (trang của segment) thì render **chính trang đó** thay vì chữ chờ (T032): Next đặt
 * ranh giới kiểm tra instant navigation trong slot `children` của `(app)/layout.tsx`, nên khung chờ
 * phải giữ trang trong cây, nếu không segment trang bị báo "dropped". Trang tự hiện chữ chờ qua
 * `PageGate` vì ở đây chưa có `ShellReadyContext`.
 */
export function ShellSkeleton({ children }: { children?: ReactNode }) {
  return children ?? <PageLoading />;
}
