"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { control, cx } from "@/shared/components/ui/styles";
import { useUI } from "@/shared/components/layout/ui-context";
import { isNavActive, NAV_ITEMS } from "@/shared/constants/navigation";

/** Nút thêm nằm giữa: hai mục điều hướng mỗi bên. */
const ADD_BUTTON_AT = 2;

export function MobileNav({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { openCreate } = useUI();

  const renderLink = (item: (typeof NAV_ITEMS)[number]) => {
    const active = isNavActive(item, pathname);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cx(control, "flex min-h-12 items-center justify-center text-center text-xs", active ? "font-bold text-brand-ink" : "font-medium text-ink")}
      >
        {item.label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Điều hướng mobile"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-line bg-white px-2 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 md:hidden"
    >
      {NAV_ITEMS.slice(0, ADD_BUTTON_AT).map(renderLink)}
      <button
        type="button"
        aria-label="Thêm việc"
        onClick={() => openCreate({ kind: "task" })}
        className={cx(control, "flex h-[52px] w-[52px] items-center justify-center justify-self-center rounded-xl bg-zest text-ink")}
      >
        <Plus className="h-6 w-6" aria-hidden />
      </button>
      {NAV_ITEMS.slice(ADD_BUTTON_AT).map(renderLink)}
    </nav>
  );
}
