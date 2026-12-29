import { DOCS_LIBRARY_LABEL, PAGE_TITLE } from "./labels";
import { CalendarDays, FolderOpen, ListChecks, Sun, type LucideIcon } from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { label: PAGE_TITLE.overview, href: "/", icon: Sun },
  { label: PAGE_TITLE.tasks, href: "/tasks", icon: ListChecks },
  { label: "Lịch", href: "/calendar", icon: CalendarDays },
  { label: DOCS_LIBRARY_LABEL, href: "/docs", icon: FolderOpen },
];

/** Mục điều hướng đang chọn: chỉ so pathname, nên `/docs?type=…` vẫn sáng mục Tài liệu. */
export function isNavActive(item: NavItem, pathname: string): boolean {
  return item.href === pathname;
}
