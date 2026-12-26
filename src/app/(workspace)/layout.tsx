import { AppShell } from "@/modules/shell";
import { getViewer } from "@/core/auth/session";
import { prefetchWorkspace } from "./workspace-prefetch";

// Layout không await session: lời gọi getViewer() được truyền xuống dạng Promise, chỉ những chỗ hiện tên /
// avatar người dùng mới chờ nó (trong <Suspense> riêng).
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell viewerPromise={getViewer()} workspaceStatePromise={prefetchWorkspace()}>
      {children}
    </AppShell>
  );
}
