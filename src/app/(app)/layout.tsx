import { AppShell } from "@/modules/shell";
import { getViewer } from "@/core/auth/session";
import { prefetchWorkspace } from "./workspace-prefetch";

// Layout không await session: lời gọi getViewer() được truyền xuống dạng Promise,
// chỉ những chỗ hiện tên / avatar người dùng mới chờ nó (trong <Suspense> riêng).
//
// Dữ liệu đọc ở trình duyệt (demo: localStorage; configured: API qua TanStack Query), nên server
// chỉ render khung chờ. Riêng chế độ configured, `prefetchWorkspace()` (cũng không await) tải trước bốn
// danh sách và đưa xuống dạng trạng thái TanStack Query để provider có dữ liệu ngay (T089). Khung chờ của AppShell vẫn đặt trang (`children`) vào cây và mỗi trang tự
// hiện chữ chờ qua `PageGate` (T032): nhờ vậy Next render được segment trang khi kiểm tra instant
// navigation, và marker `connection()` của /docs, /calendar nằm được ngay trong trang của nó.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell viewerPromise={getViewer()} workspaceStatePromise={prefetchWorkspace()}>
      {children}
    </AppShell>
  );
}
