import { AppShell } from "@/components/layout/app-shell";
import { getViewer } from "@/server/auth/session";

// Layout không await session: lời gọi getViewer() được truyền xuống dạng Promise,
// chỉ những chỗ hiện tên / avatar người dùng mới chờ nó (trong <Suspense> riêng).
//
// Dữ liệu đọc ở trình duyệt (demo: localStorage; configured: API qua TanStack Query), nên server
// chỉ render khung chờ. Khung chờ của AppShell vẫn đặt trang (`children`) vào cây và mỗi trang tự
// hiện chữ chờ qua `PageGate` (T032): nhờ vậy Next render được segment trang khi kiểm tra instant
// navigation, và marker `connection()` của /docs, /calendar nằm được ngay trong trang của nó.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell viewerPromise={getViewer()}>{children}</AppShell>;
}
