"use client";

import { createContext, use, useContext } from "react";
import type { DocKind, ISODate } from "@/shared/types";

export interface ViewerInfo {
  name: string;
  email: string | null;
  image: string | null;
  isDemo: boolean;
  /** Đã cấp quyền Google Drive (drive.file) hay chưa. */
  driveConnected: boolean;
  /** Đã cấp quyền Google Calendar (calendar.readonly) hay chưa. */
  calendarConnected: boolean;
  /** Đã cấp quyền ghi lịch (calendar.events) hay chưa — công tắc đẩy hạn chót lên lịch. */
  calendarEventsConnected: boolean;
  /** Đã cấp quyền Gmail (gmail.labels: chỉ đọc số thư chưa đọc) hay chưa. */
  gmailConnected: boolean;
}

export type CreateRequest =
  | { kind: "task"; spaceId?: string; projectId?: string }
  | { kind: "space" }
  | { kind: "project"; spaceId: string }
  | { kind: "doc"; docKind?: DocKind; spaceId?: string; projectId?: string }
  /** Gắn file có sẵn trên Drive qua Google Picker; chỉ chế độ configured, demo không mở qua đây. */
  | { kind: "attach"; spaceId?: string; projectId?: string };

export interface UIContextValue {
  /** null = đã bật đăng nhập nhưng chưa có phiên (`WorkspaceGate` chuyển về /login). */
  viewerPromise: Promise<ViewerInfo | null>;
  /** Thời điểm mở app, cố định trong suốt phiên để render ổn định. */
  now: Date;
  today: ISODate;
  query: string;
  setQuery: (value: string) => void;
  notify: (message: string) => void;
  openCreate: (request: CreateRequest) => void;
  /** Mở hộp thoại tìm kiếm Ctrl+K. */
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
  calendarEventsConnected: false,
  gmailConnected: false,
};

/** Người dùng hiện tại. Component gọi hook này phải nằm trong <Suspense>. */
export function useViewer(): ViewerInfo {
  return use(useUI().viewerPromise) ?? SIGNED_OUT;
}

/** `matchesQuery` lọc danh sách của trang đang mở. */
export { matchesQuery } from "@/shared/utils/search";
