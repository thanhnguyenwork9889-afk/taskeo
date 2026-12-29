"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { APP_NAME, appEnvLabel, getAppEnv, type AppEnv } from "@/core/app";
import { Logo } from "@/shared/components/ui/logo";
import { useWorkspace } from "@/modules/workspace";
import { control, cx } from "@/shared/components/ui/styles";
import { googleStatus } from "@/shared/utils/google/google-status";
import { DriveStorageMeter } from "@/modules/docs";
import { GoogleSwitch } from "@/modules/auth";
import { isNavActive, NAV_ITEMS } from "@/shared/constants/navigation";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { navCounts } from "../../services/nav-counts";
import { SignOutForm } from "./sign-out-form";

// NEXT_PUBLIC_* được inline lúc build nên server và client cho cùng giá trị (không lệch hydration).
const APP_ENV = getAppEnv();
const ENV_LABEL = appEnvLabel(APP_ENV);
// Production không có nhãn nên không cần màu.
const ENV_PILL_CLASS: Record<Exclude<AppEnv, "production">, string> = {
  development: "bg-brand-soft text-muted",
};
const ENV_PILL = APP_ENV !== "production" && ENV_LABEL ? { label: ENV_LABEL, className: ENV_PILL_CLASS[APP_ENV] } : null;

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
  /** Đóng ngăn kéo mà không xoá bộ lọc của trang (khác `onNavigate`). */
  onCloseDrawer: () => void;
}

export function Sidebar({ open, onNavigate, onCloseDrawer }: SidebarProps) {
  return (
    <aside
      className={cx(
        "fixed inset-y-0 left-0 z-40 flex w-60 flex-col gap-5 overflow-y-auto border-r border-line bg-white px-3 py-5 transition-transform lg:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full max-lg:invisible",
      )}
    >
      <Brand onNavigate={onNavigate} />
      <SearchButton onCloseDrawer={onCloseDrawer} />
      <MainNav onNavigate={onNavigate} />
      <SpaceList onNavigate={onNavigate} />
      <div className="mt-auto border-t border-line-strong pt-3">
        <Suspense
          fallback={
            <div className="flex items-center gap-2 px-2 text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              Đang kiểm tra phiên...
            </div>
          }
        >
          <SessionStatus />
        </Suspense>
      </div>
    </aside>
  );
}

type NavigateProps = Pick<SidebarProps, "onNavigate">;

const navRow = cx(control, "flex w-full items-center gap-3 px-3");

function Brand({ onNavigate }: NavigateProps) {
  return (
    <Link href="/" onClick={onNavigate} className={cx(control, "flex items-center gap-2.5 px-2 text-[19px] font-bold tracking-tight")}>
      <Logo className="h-[30px] w-[30px] shrink-0" />
      <span className="whitespace-nowrap">{APP_NAME}</span>
      {ENV_PILL && (
        <span
          aria-label={`Môi trường: ${ENV_PILL.label}`}
          className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-normal", ENV_PILL.className)}
        >
          {ENV_PILL.label}
        </span>
      )}
    </Link>
  );
}

/** Mở hộp thoại tìm kiếm chung; đóng ngăn kéo trước để nó không nằm dưới hộp thoại. */
function SearchButton({ onCloseDrawer }: Pick<SidebarProps, "onCloseDrawer">) {
  const { openSearch } = useUI();
  const open = () => {
    onCloseDrawer();
    openSearch();
  };
  return (
    <button type="button" onClick={open} className={cx(navRow, "border border-line-strong bg-white text-left text-sm text-muted hover:bg-brand-faint")}>
      <Search className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">Tìm kiếm</span>
      <kbd className="whitespace-nowrap font-sans text-xs">Ctrl K</kbd>
    </button>
  );
}

/** Nghĩa của số cạnh mục, đọc cho trình đọc màn hình. */
const NAV_COUNT_MEANING: Partial<Record<string, string>> = {
  "/": "việc đến hạn hoặc quá hạn",
  "/tasks": "việc chưa xong",
};

function NavCount({ count, meaning }: { count: number | undefined; meaning: string | undefined }) {
  if (count === undefined) return null;
  return (
    <>
      <span aria-hidden className="text-[13px] font-medium tabular-nums">
        {count}
      </span>
      <span className="sr-only">
        , {count} {meaning}
      </span>
    </>
  );
}

function MainNav({ onNavigate }: NavigateProps) {
  const pathname = usePathname();
  const { tasks } = useWorkspace();
  const { today } = useUI();
  const counts = navCounts(tasks, today);

  return (
    <nav aria-label="Điều hướng chính" className="space-y-0.5">
      {NAV_ITEMS.map((item) => {
        const active = isNavActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(navRow, "text-[15px]", active ? "bg-brand-soft font-semibold text-brand-ink" : "font-medium text-ink hover:bg-canvas")}
          >
            <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
            <span className="flex-1">{item.label}</span>
            <NavCount count={counts[item.href]} meaning={NAV_COUNT_MEANING[item.href]} />
          </Link>
        );
      })}
    </nav>
  );
}

/** Tiêu đề dẫn tới trang mọi không gian, kèm nút tạo mới. */
function SpaceHeading({ onNavigate }: NavigateProps) {
  const pathname = usePathname();
  const { openCreate } = useUI();

  return (
    <div className="flex items-center justify-between">
      <h2 className="min-w-0 flex-1 text-[13px] font-semibold text-muted">
        <Link
          href="/spaces"
          onClick={onNavigate}
          aria-current={pathname === "/spaces" ? "page" : undefined}
          className={cx(navRow, "hover:bg-canvas aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-ink")}
        >
          {PAGE_TITLE.spaces}
        </Link>
      </h2>
      <button
        type="button"
        aria-label="Tạo không gian"
        onClick={() => openCreate({ kind: "space" })}
        className={cx(control, "flex w-11 shrink-0 items-center justify-center text-muted hover:bg-canvas")}
      >
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

function SpaceList({ onNavigate }: NavigateProps) {
  const pathname = usePathname();
  const { spaces } = useWorkspace();

  return (
    <div className="space-y-0.5">
      <SpaceHeading onNavigate={onNavigate} />
      <nav aria-label={PAGE_TITLE.spaces} className="space-y-0.5">
        {spaces.map((space) => {
          const href = `/spaces/${space.id}`;
          const active = pathname === href;
          return (
            <Link
              key={space.id}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(navRow, "text-sm", active ? "bg-brand-soft font-semibold text-brand-ink" : "text-ink hover:bg-canvas")}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: space.color }} aria-hidden />
              <span className="truncate">{space.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function SessionStatus() {
  const viewer = useViewer();
  const google = googleStatus(viewer);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-2 text-xs text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-brand" />
        {viewer.isDemo ? "Chế độ demo · Dữ liệu mẫu trên trình duyệt" : "Đã đăng nhập Google"}
      </div>
      {/* key: đổi quyền thì dựng lại để hộp xác nhận cũ không còn mở (Calendar → cả hai cũng là đổi). */}
      {google !== "hidden" && (
        <GoogleSwitch
          key={`${viewer.driveConnected}-${viewer.calendarConnected}-${viewer.gmailConnected}`}
          driveConnected={viewer.driveConnected}
          calendarConnected={viewer.calendarConnected}
          gmailConnected={viewer.gmailConnected}
        />
      )}
      {/* Khối dung lượng gọi Drive API nên chỉ theo drive.file, không theo công tắc. */}
      {viewer.driveConnected && <DriveStorageMeter />}
      {/* Dưới md menu tài khoản của topbar bị ẩn: đây là đường đăng xuất duy nhất trên điện thoại. */}
      {!viewer.isDemo && (
        <div className="border-t border-line px-2 pt-3 md:hidden">
          <p className="truncate text-xs text-muted">{viewer.email ?? viewer.name}</p>
          <SignOutForm />
        </div>
      )}
    </div>
  );
}
