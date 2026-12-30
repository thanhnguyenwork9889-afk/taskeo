"use client";

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { HydrationBoundary, type DehydratedState } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toISODate } from "@/shared/utils/dates/dates";
import { useSessionStart } from "@/modules/workspace";
import { CreateDialog } from "./create-dialog";
import { cleanedLocation, driveNoticeFromParams } from "@/shared/utils/google/drive-notice";
import { usePruneProjectDrafts } from "@/modules/projects";
import { usePruneTaskDrafts } from "@/modules/tasks";
import { MobileNav } from "./navigation/mobile-nav";
import { RevokedGrantNotice } from "./revoked-grant-notice";
import { ShellReadyContext } from "@/shared/components/layout/page-gate";
import { QueryProvider } from "@/core/query-provider";
import { SearchDialog, isSearchShortcut } from "@/modules/search";

import { Sidebar } from "./navigation/sidebar";
import { MobileHeader, Topbar } from "./navigation/topbar";
import { UIContext, useUI, type CreateRequest, type UIContextValue, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { openDialogs } from "@/shared/components/ui/open-dialogs";
import { WorkspaceGate } from "./workspace/workspace-gate";

const TOAST_MS = 3500;

/**
 * `?drive=<mã>` (wrong-account từ callback signIn, disconnected / disconnect-failed từ ngắt kết nối Drive…) →
 * hiện thông báo rồi bỏ tham số khỏi URL.
 */
function DriveNotice() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { notify } = useUI();
  const notice = driveNoticeFromParams(params);
  const target = cleanedLocation(pathname, params);
  useEffect(() => {
    if (!notice) return;
    notify(notice);
    router.replace(target, { scroll: false });
  }, [notice, target, router, notify]);
  return null;
}

function Toast({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="fixed bottom-24 left-1/2 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2 rounded-xl border border-line-strong bg-white px-5 py-4 text-sm shadow-lg md:bottom-6"
    >
      {message}
    </div>
  );
}

interface ShellFrameProps {
  children: ReactNode;
  createRequest: CreateRequest | null;
  onCloseCreate: () => void;
  searchOpen: boolean;
  onCloseSearch: () => void;
}

/** Ngăn kéo điều hướng dưới `lg`: Esc đóng; `closeDrawer` trả focus về nút đã mở nó. */
function useDrawer() {
  const [menuOpen, setMenuOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const openMenu = (event: MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget;
    setMenuOpen(true);
  };
  // Nút trong ngăn kéo sắp bị ẩn: hộp thoại mở sau đó ghi nhớ focus để trả lại, nên phải đặt vào chỗ còn thấy.
  const closeDrawer = () => {
    if (!menuOpen) return;
    setMenuOpen(false);
    opener.current?.focus();
  };
  return { menuOpen, setMenuOpen, openMenu, closeDrawer };
}

/** Phần shell đọc workspace (sidebar, topbar, trang, hộp thoại tạo mới / tìm kiếm). */
function ShellFrame({ children, createRequest, onCloseCreate, searchOpen, onCloseSearch }: ShellFrameProps) {
  const { setQuery } = useUI();
  const { menuOpen, setMenuOpen, openMenu, closeDrawer } = useDrawer();
  usePruneTaskDrafts();
  usePruneProjectDrafts();

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setQuery("");
  }, [setMenuOpen, setQuery]);

  return (
    <>
      {menuOpen && (
        <button type="button" aria-label="Đóng điều hướng" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-30 bg-ink/30 lg:hidden" />
      )}
      <Sidebar open={menuOpen} onNavigate={closeMenu} onCloseDrawer={closeDrawer} />
      <div className="lg:ml-60">
        <MobileHeader onOpenMenu={openMenu} />
        <Topbar onOpenMenu={openMenu} />
        <main className="mx-auto max-w-[1500px] px-4 pb-28 pt-5 md:px-8 md:pb-8 md:pt-8">
          <ShellReadyContext value>{children}</ShellReadyContext>
          <footer className="mt-8 text-xs text-muted">Không gian cho những điều quan trọng.</footer>
        </main>
      </div>
      <MobileNav onNavigate={closeMenu} />
      {createRequest && <CreateDialog request={createRequest} onClose={onCloseCreate} />}
      {/* Hai lớp chắn cho "chỉ gọi API khi đã mở": mount có điều kiện ở đây, và cờ `open` truyền xuống cổng `searchQueryGates` của hộp thoại. */}
      {searchOpen && (
        <Suspense fallback={null}>
          <SearchDialog open={searchOpen} onClose={onCloseSearch} />
        </Suspense>
      )}
    </>
  );
}

/** Ctrl+K / Cmd+K ở mọi trang trong (workspace) mở hộp thoại tìm kiếm. */
function useSearchHotkey(openSearch: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      // Ngăn chi tiết công việc không chặn tìm kiếm: hộp tìm kiếm mở đè lên nó.
      if (openDialogs().some((node) => !node.hasAttribute("data-slide-over"))) return;
      openSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch]);
}

function useToast(): [string, (message: string) => void] {
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  return [toast, setToast];
}

interface AppShellProps {
  viewerPromise: Promise<ViewerInfo | null>;
  /**
   * Trạng thái TanStack Query của workspace do server tải trước; `null` = không có (demo, chưa đăng nhập,
   * lỗi): client tự tải như trước.
   */
  workspaceStatePromise?: Promise<DehydratedState | null>;
  children: ReactNode;
}

const NO_WORKSPACE_STATE: Promise<DehydratedState | null> = Promise.resolve(null);

/**
 * Nạp trạng thái đã tải trước vào QueryClient trước khi `ApiWorkspaceProvider` render (treo như
 * `use(viewerPromise)`).
 */
function WorkspaceHydration({ statePromise, children }: { statePromise: Promise<DehydratedState | null>; children: ReactNode }) {
  const state = use(statePromise);
  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}

/** Thông báo `?drive=` và toast nằm ngoài cổng: không đọc workspace, và vẫn hiện khi cổng đang chờ. */
export function AppShell({ viewerPromise, workspaceStatePromise = NO_WORKSPACE_STATE, children }: AppShellProps) {
  const now = useSessionStart();
  const [query, setQuery] = useState("");
  const [toast, notify] = useToast();
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const openSearch = useCallback(() => setSearchOpen(true), []);
  useSearchHotkey(openSearch);

  const pending = children;

  const value = useMemo<UIContextValue | null>(
    () =>
      now ? { viewerPromise, now, today: toISODate(now), query, setQuery, notify, openCreate: setCreateRequest, openSearch } : null,
    [viewerPromise, now, query, notify, openSearch],
  );

  return (
    <QueryProvider>
      {value ? (
        <UIContext.Provider value={value}>
          <div className="min-h-screen overflow-x-clip">
            <Suspense fallback={pending}>
              <WorkspaceHydration statePromise={workspaceStatePromise}>
                <WorkspaceGate viewerPromise={viewerPromise} pending={pending}>
                  <ShellFrame
                    createRequest={createRequest}
                    onCloseCreate={() => setCreateRequest(null)}
                    searchOpen={searchOpen}
                    onCloseSearch={() => setSearchOpen(false)}
                  >
                    {children}
                  </ShellFrame>
                </WorkspaceGate>
              </WorkspaceHydration>
            </Suspense>
            <Suspense fallback={null}>
              <DriveNotice />
            </Suspense>
            <Suspense fallback={null}>
              <RevokedGrantNotice />
            </Suspense>
            {toast && <Toast message={toast} />}
          </div>
        </UIContext.Provider>
      ) : (
        pending
      )}
    </QueryProvider>
  );
}
