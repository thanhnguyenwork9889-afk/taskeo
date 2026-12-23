"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid, Plus } from "lucide-react";
import { APP_NAME, appEnvLabel, getAppEnv, type AppEnv } from "@/core/app";
import { useWorkspace } from "@/modules/workspace";
import { SpaceIcon } from "@/shared/components/ui/space-icon";
import { control, cx } from "@/shared/components/ui/styles";
import { googleStatus } from "@/shared/utils/google-status";
import { DriveStorageMeter, parseDocKindParam } from "@/modules/docs";
import { GoogleSwitch } from "@/modules/auth";
import { isNavActive, NAV_ITEMS } from "@/shared/constants/navigation";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { SignOutForm } from "./sign-out-form";

// NEXT_PUBLIC_* được inline lúc build nên server và client cho cùng giá trị (không lệch hydration).
const APP_ENV = getAppEnv();
const ENV_LABEL = appEnvLabel(APP_ENV);
// Production không có nhãn nên không cần màu.
const ENV_PILL_CLASS: Record<Exclude<AppEnv, "production">, string> = {
  development: "bg-slate-100 text-slate-700",
};
const ENV_PILL = APP_ENV !== "production" && ENV_LABEL ? { label: ENV_LABEL, className: ENV_PILL_CLASS[APP_ENV] } : null;

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export function Sidebar({ open, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Cùng parser với tiêu đề tab và <h1> của /docs: `?type=` rác hoặc lặp coi là không lọc, nên mục
  // "Kho lưu trữ" vẫn sáng. Chỉ /docs có `?type=`; trang khác không xét.
  const type = pathname === "/docs" ? parseDocKindParam(searchParams.getAll("type")) : null;
  const { spaces } = useWorkspace();
  const { openCreate } = useUI();

  return (
    <aside
      className={cx(
        "fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col overflow-y-auto border-r border-[#ECECF2] bg-white px-5 py-8 transition-transform lg:translate-x-0",
        // Khi đóng trên màn nhỏ: invisible để các link không nhận focus bằng Tab.
        open ? "translate-x-0" : "-translate-x-full max-lg:invisible",
      )}
    >
      <Link href="/" onClick={onNavigate} className="mb-10 flex items-center gap-3 px-3 text-[23px] font-bold tracking-[-0.8px]">
        <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-brand text-white">
          <LayoutGrid className="h-5 w-5" aria-hidden />
        </span>
        {APP_NAME}
        {ENV_PILL && (
          <span
            aria-label={`Môi trường: ${ENV_PILL.label}`}
            className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-normal", ENV_PILL.className)}
          >
            {ENV_PILL.label}
          </span>
        )}
      </Link>

      <nav aria-label="Điều hướng chính" className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item, pathname, type);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                control,
                "flex w-full items-center gap-3 px-3 text-sm",
                active ? "bg-brand-soft font-semibold text-brand-ink" : "text-[#666675] hover:bg-canvas",
              )}
            >
              <item.icon className="h-5 w-5 shrink-0" aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mb-2 mt-8 flex items-center justify-between pl-3">
        <h2 className="text-xs font-semibold tracking-[1px] text-[#747481]">KHÔNG GIAN LÀM VIỆC</h2>
        <button
          type="button"
          aria-label="Thêm không gian"
          onClick={() => openCreate({ kind: "space" })}
          className={cx(control, "flex w-11 items-center justify-center text-[#747481]")}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <nav aria-label="Không gian" className="space-y-1">
        {spaces.map((space) => {
          const href = `/spaces/${space.id}`;
          const active = pathname === href;
          return (
            <Link
              key={space.id}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                control,
                "flex w-full items-center gap-3 px-3 text-sm",
                active ? "bg-brand-soft text-brand-ink" : "text-[#666675] hover:bg-canvas",
              )}
            >
              <span className="flex shrink-0" style={{ color: space.color }} aria-hidden>
                <SpaceIcon icon={space.icon} className="h-3.5 w-3.5" />
              </span>
              <span className="truncate">{space.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-10">
        <Suspense
          fallback={
            <div className="flex items-center gap-2 px-2 text-xs text-[#737380]">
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

function SessionStatus() {
  const viewer = useViewer();
  const google = googleStatus(viewer);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-2 text-xs text-[#737380]">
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
      {/* Dưới md menu tài khoản của topbar bị ẩn: đây là đường đăng xuất duy nhất trên điện thoại (T131 · TC06). */}
      {!viewer.isDemo && (
        <div className="border-t border-[#ECECF2] px-2 pt-3 md:hidden">
          <p className="truncate text-xs text-muted">{viewer.email ?? viewer.name}</p>
          <SignOutForm />
        </div>
      )}
    </div>
  );
}
