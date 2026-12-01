"use client";

import { createContext, use, useContext } from "react";
import { normalizeSearchText } from "@/domain/search";
import type { DocKind, ISODate } from "@/domain/types";

export interface ViewerInfo {
  name: string;
  email: string | null;
  image: string | null;
  isDemo: boolean;
  /** Đã cấp quyền Google Drive (drive.file) hay chưa. */
  driveConnected: boolean;
  /** Đã cấp quyền Google Calendar (calendar.readonly) hay chưa. */
  calendarConnected: boolean;
}

export type CreateRequest =
  | { kind: "task"; spaceId?: string; projectId?: string }
  | { kind: "space" }
  | { kind: "project"; spaceId: string }
  | { kind: "doc"; docKind?: DocKind; spaceId?: string; projectId?: string }
  /** Gắn file có sẵn trên Drive qua Google Picker (T018); chỉ chế độ configured, demo không mở qua đây. */
  | { kind: "attach"; spaceId?: string; projectId?: string };

export interface UIContextValue {
  /** null = đã bật đăng nhập nhưng chưa có phiên (SessionGuard sẽ chuyển về /login). */
  viewerPromise: Promise<ViewerInfo | null>;
  /** Thời điểm mở app, cố định trong suốt phiên để render ổn định. */
  now: Date;
  today: ISODate;
  query: string;
  setQuery: (value: string) => void;
  notify: (message: string) => void;
  openCreate: (request: CreateRequest) => void;
  /**
   * Mở hộp thoại tìm kiếm Ctrl+K (T023). Có mặt ở context vì ngoài phím tắt còn hai nút bấm mở
   * nó (nút `Ctrl K` ở topbar, nút trên mobile) — Ctrl+K không tồn tại trên điện thoại.
   */
  openSearch: () => void;
}

export const UIContext = createContext<UIContextValue | null>(null);

export function useUI(): UIContextValue {
  const value = useContext(UIContext);
  if (!value) throw new Error("useUI phải được dùng bên trong AppShell");
  return value;
}

const SIGNED_OUT: ViewerInfo = {
  name: "Bạn",
  email: null,
  image: null,
  isDemo: false,
  driveConnected: false,
  calendarConnected: false,
};

/** Người dùng hiện tại. Component gọi hook này phải nằm trong <Suspense>. */
export function useViewer(): ViewerInfo {
  return use(useUI().viewerPromise) ?? SIGNED_OUT;
}

/**
 * So khớp không phân biệt hoa thường theo tiếng Việt, dùng để lọc danh sách của trang đang mở.
 *
 * Chuẩn hoá đi qua `normalizeSearchText` của `@/domain/search` (một nguồn duy nhất, dùng chung
 * với hộp thoại tìm kiếm Ctrl+K). Chữ ký và hành vi giữ nguyên — **từ khoá rỗng trả `true`**
 * ("chưa lọc gì thì hiện hết"), ngược với `searchEntries` của palette vốn trả 0 kết quả.
 */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return fields.some((field) => field !== null && field !== undefined && normalizeSearchText(field).includes(needle));
}
