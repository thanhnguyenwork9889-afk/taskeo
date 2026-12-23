"use client";

import { Suspense, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { HydrationBoundary, type DehydratedState } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toISODate } from "@/shared/utils/dates";
import { useSessionStart } from "@/modules/workspace";
import { CreateDialog } from "./create-dialog";
import { cleanedLocation, driveNoticeFromParams } from "@/shared/utils/drive-notice";
import { usePruneTaskDrafts } from "@/modules/tasks";
import { MobileNav } from "./mobile-nav";
import { RevokedGrantNotice } from "./revoked-grant-notice";
import { ShellReadyContext } from "@/shared/components/layout/page-gate";
import { QueryProvider } from "@/core/query-provider";
import { SearchDialog, isSearchShortcut } from "@/modules/search";

import { Sidebar } from "./sidebar";
import { MobileHeader, Topbar } from "./topbar";
import { UIContext, useUI, type CreateRequest, type UIContextValue, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { WorkspaceGate } from "./workspace-gate";

const TOAST_MS = 3500;

/** `?drive=<mã>` (wrong-account từ callback signIn, disconnected / disconnect-failed từ ngắt kết nối Drive…) → hiện thông báo rồi bỏ tham số khỏi URL. */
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
      className="fixed bottom-24 left-1/2 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2 rounded-xl border border-[#DED7EE] bg-white px-5 py-4 text-sm shadow-lg md:bottom-6"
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

/**
 * Phần shell đọc workspace (sidebar, topbar, trang, hộp thoại tạo mới / tìm kiếm). Chỉ render
 * **bên trong** `WorkspaceGate`, tức đã có provider và `useWorkspace()` đọc đúng nguồn của phiên.
 */
function ShellFrame({ children, createRequest, onCloseCreate, searchOpen, onCloseSearch }: ShellFrameProps) {
  const { setQuery } = useUI();
  const [menuOpen, setMenuOpen] = useState(false);
  usePruneTaskDrafts();

  // Menu mobile: Esc để đóng.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setQuery("");
  }, [setQuery]);

  return (
    <>
      {menuOpen && (
        <button type="button" aria-label="Đóng điều hướng" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" />
      )}
      <Sidebar open={menuOpen} onNavigate={closeMenu} />
      <div className="lg:ml-[264px]">
        <MobileHeader onOpenMenu={() => setMenuOpen(true)} />
        <Topbar onOpenMenu={() => setMenuOpen(true)} />
        <main className="mx-auto max-w-[1500px] px-4 pb-28 pt-5 md:px-8 md:pb-8 md:pt-8">
          <ShellReadyContext value>{children}</ShellReadyContext>
          <footer className="mt-8 text-xs text-[#777582]">Không gian cho những điều quan trọng.</footer>
        </main>
      </div>
      <MobileNav onNavigate={() => setQuery("")} />
      {createRequest && <CreateDialog request={createRequest} onClose={onCloseCreate} />}
      {/*
        Hai lớp chắn cho "chỉ gọi API khi đã mở": mount **có điều kiện** ở đây, và cờ `open`
        truyền xuống cổng `searchQueryGates` của hộp thoại. <Suspense> ở đây là **phòng xa**:
        boundary thật nằm **bên trong** `SearchDialog` (trong `Modal`, quanh phần gọi
        `useViewer()`), nên lúc chờ viewer thì khung hộp thoại vẫn hiện và fallback ngoài này
        không được dùng — ca `search-dialog.test.tsx` "vẫn có ô nhập gõ được, và chữ đã gõ còn
        nguyên khi phiên về" khẳng định đúng điều đó. Giữ lớp ngoài để một `useViewer()` thêm
        vào ngoài `Modal` không làm cả shell trắng.
      */}
      {searchOpen && (
        <Suspense fallback={null}>
          <SearchDialog open={searchOpen} onClose={onCloseSearch} />
        </Suspense>
      )}
    </>
  );
}

/** Ctrl+K / Cmd+K ở mọi trang trong (app) mở hộp thoại tìm kiếm. */
function useSearchHotkey(openSearch: () => void) {
  // `preventDefault` kể cả khi không mở gì, để trình duyệt không nhảy vào ô tìm kiếm của nó
  // (Firefox) và kéo focus ra khỏi hộp thoại đang mở. Đang có hộp thoại thì **không** mở thêm: hai
  // `Modal` xếp lớp là hai `aria-modal` cùng lúc, trùng `id="modal-title"`, và Esc đóng cả hai rồi
  // focus rơi về `<body>`.
  //
  // Hỏi DOM chứ không liệt kê state của từng hộp thoại: repo có 10 chỗ render `<Modal>`, trong đó
  // sáu cái nằm ở các module khác và `google-switch.tsx` với state cục bộ mà `AppShell` không thấy được
  // (vòng review lại bắt đúng chỗ này — bản đầu chỉ biết hộp thoại tạo mới và chính nó).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      if (document.querySelector('[role="dialog"]') !== null) return;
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
   * Trạng thái TanStack Query của workspace do server tải trước (`prefetchWorkspace`, T089); `null` = không có
   * (demo, chưa đăng nhập, lỗi): client tự tải như trước. Vắng prop thì như `null`.
   */
  workspaceStatePromise?: Promise<DehydratedState | null>;
  children: ReactNode;
}

const NO_WORKSPACE_STATE: Promise<DehydratedState | null> = Promise.resolve(null);

/** Nạp trạng thái đã tải trước vào QueryClient trước khi `ApiWorkspaceProvider` render (treo như `use(viewerPromise)`). */
function WorkspaceHydration({ statePromise, children }: { statePromise: Promise<DehydratedState | null>; children: ReactNode }) {
  const state = use(statePromise);
  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}

/**
 * Thứ tự lớp (T029 · P5): `QueryProvider` ngoài cùng → `UIContext` → `<Suspense>` (khung chờ khi
 * chờ phiên / prerender) → `WorkspaceHydration` (T089: nạp dữ liệu server tải trước) → `WorkspaceGate` (chọn provider demo / API theo phiên) → `ShellFrame`
 * (bọc trang trong `ShellReadyContext` để `PageGate` của trang hiện nội dung — T032).
 * Thông báo `?drive=` và toast nằm ngoài cổng: không đọc workspace, và vẫn hiện khi cổng đang chờ.
 */
export function AppShell({ viewerPromise, workspaceStatePromise = NO_WORKSPACE_STATE, children }: AppShellProps) {
  const now = useSessionStart();
  const [query, setQuery] = useState("");
  const [toast, notify] = useToast();
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const openSearch = useCallback(() => setSearchOpen(true), []);
  useSearchHotkey(openSearch);

  // Khung chờ (chưa có mốc giờ phiên khi render ở server / hydrate, đang chờ `viewerPromise`, store
  // demo chưa nạp, API workspace đang tải lần đầu hoặc đang chuyển về `/login`) **chính là trang**,
  // render ngoài `ShellFrame` (T032). Next chèn ranh giới kiểm tra instant navigation vào slot
  // `children`; nếu khung chờ thay mất `children` thì segment trang bị báo "dropped". Ở đây chưa có
  // `ShellReadyContext`, nên `PageGate` trong trang tự hiện chữ chờ. Chuyển sang `ShellFrame` thì
  // cây trang mount lại một lần — vô hại vì lúc chờ `PageGate` chưa render nội dung nào có state.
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
          <div className="min-h-screen overflow-x-hidden">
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
