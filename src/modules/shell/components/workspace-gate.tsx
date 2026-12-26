"use client";

import { use, useCallback, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  workspaceSourceFor,
  DemoWorkspaceProvider,
  ApiWorkspaceProvider,
  type WorkspaceLoadError as LoadError,
} from "@/modules/workspace";
import { useUI, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { WorkspaceLoadError } from "./workspace-load-error";

// Cổng chọn nguồn dữ liệu workspace theo phiên, nằm trong `<Suspense>` của `AppShell`: `use(viewerPromise)`
// treo khi prerender / lúc chờ phiên → khung chờ.
// - demo → `DemoWorkspaceProvider` (localStorage).
// - api → `ApiWorkspaceProvider`: lỗi ghi → `notify`; 401 → `/login`; GET lỗi → `WorkspaceLoadError`.
// - signed-out → đã bật đăng nhập mà phiên không hợp lệ: về `/login`, trong lúc chờ
//   chỉ hiện khung chờ, không đọc store nào.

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
  /** Khung chờ khi workspace chưa sẵn sàng: chính trang của segment, không bọc `ShellFrame`. */
  pending: ReactNode;
}

export function WorkspaceGate({ viewerPromise, children, pending }: WorkspaceGateProps) {
  const source = workspaceSourceFor(use(viewerPromise));
  if (source === "demo") return <DemoWorkspaceProvider fallback={pending}>{children}</DemoWorkspaceProvider>;
  if (source === "api") return <ApiWorkspaceGate pending={pending}>{children}</ApiWorkspaceGate>;
  return <SignedOutGate pending={pending} />;
}
