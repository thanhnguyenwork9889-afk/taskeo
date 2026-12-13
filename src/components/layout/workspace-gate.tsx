"use client";

import { use, useCallback, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { workspaceSourceFor } from "@/domain/workspace-sync";
import { DemoWorkspaceProvider } from "@/store/demo-workspace-provider";
import { ApiWorkspaceProvider, type WorkspaceLoadError as LoadError } from "@/store/workspace-api-provider";
import { useUI, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { WorkspaceLoadError } from "./workspace-load-error";

// Cổng chọn nguồn dữ liệu workspace theo phiên (T029 · P5), nằm trong `<Suspense>` của `AppShell`:
// `use(viewerPromise)` treo khi prerender / lúc chờ phiên → khung chờ. Mọi nhánh chờ trả `pending`
// (khung chờ vẫn đặt trang vào cây, để Next render được segment trang — T032), trừ khối lỗi.
//   - demo       → `DemoWorkspaceProvider` (localStorage). **Không** mount provider API, nên demo
//                  không có request nào tới `/api/spaces|projects|tasks|activities`.
//   - api        → `ApiWorkspaceProvider`: lỗi ghi → `notify`; 401 → `/login` (luồng T026, như
//                  `proxy.ts` và `server/auth/actions.ts`); GET lỗi → `WorkspaceLoadError`.
//   - signed-out → đã bật đăng nhập mà phiên không hợp lệ: về `/login` (thay `SessionGuard` cũ),
//                  trong lúc chờ chỉ hiện khung chờ, không đọc store nào.

const LOGIN_PATH = "/login";

/** Ổn định qua các lần render (router của Next ổn định) và idempotent: gọi lại chỉ thay cùng URL. */
function useGoToLogin(): () => void {
  const router = useRouter();
  return useCallback(() => router.replace(LOGIN_PATH), [router]);
}

function renderLoadError({ message, retry }: LoadError): ReactNode {
  return <WorkspaceLoadError message={message} onRetry={retry} />;
}

function ApiWorkspaceGate({ children, pending }: { children: ReactNode; pending: ReactNode }) {
  const { notify } = useUI();
  const goToLogin = useGoToLogin();
  return (
    <ApiWorkspaceProvider fallback={pending} renderError={renderLoadError} onError={notify} onUnauthorized={goToLogin}>
      {children}
    </ApiWorkspaceProvider>
  );
}

function SignedOutGate({ pending }: { pending: ReactNode }) {
  const goToLogin = useGoToLogin();
  useEffect(() => {
    goToLogin();
  }, [goToLogin]);
  return pending;
}

interface WorkspaceGateProps {
  viewerPromise: Promise<ViewerInfo | null>;
  /** Khung shell khi đã có workspace (`ShellFrame` + trang). */
  children: ReactNode;
  /**
   * Khung chờ khi workspace chưa sẵn sàng: chính trang của segment, không bọc `ShellFrame` (truyền
   * từ `AppShell`, T032). Không lấy `children` ở đây làm khung chờ được: `children` là cả
   * `ShellFrame`, render nó ngoài provider thì `useWorkspace()` rơi về store demo toàn cục.
   */
  pending: ReactNode;
}

export function WorkspaceGate({ viewerPromise, children, pending }: WorkspaceGateProps) {
  const source = workspaceSourceFor(use(viewerPromise));
  if (source === "demo") return <DemoWorkspaceProvider fallback={pending}>{children}</DemoWorkspaceProvider>;
  if (source === "api") return <ApiWorkspaceGate pending={pending}>{children}</ApiWorkspaceGate>;
  return <SignedOutGate pending={pending} />;
}
