"use client";

import { createContext, use, useContext } from "react";
import type { DocKind, ISODate } from "@/shared/types/types";

export interface ViewerInfo {
  name: string;
  email: string | null;
  image: string | null;
  isDemo: boolean;
  /** Đã cấp quyền Google Drive (drive.file) hay chưa. */
  driveConnected: boolean;
  /** Đã cấp quyền Google Calendar (calendar.readonly) hay chưa. */
  calendarConnected: boolean;
  /** Đã cấp quyền ghi lịch (calendar.events) hay chưa — công tắc đẩy hạn chót lên lịch (T030). */
  calendarEventsConnected: boolean;
  /** Đã cấp quyền Gmail (gmail.labels: chỉ đọc số thư chưa đọc) hay chưa (T096). */
  gmailConnected: boolean;
}

export type CreateRequest =
  | { kind: "task"; spaceId?: string; projectId?: string }
  | { kind: "space" }
  | { kind: "project"; spaceId: string }
  | { kind: "doc"; docKind?: DocKind; spaceId?: string; projectId?: string }
  /** Gắn file có sẵn trên Drive qua Google Picker (T018); chỉ chế độ configured, demo không mở qua đây. */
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
  calendarEventsConnected: false,
  gmailConnected: false,
};

/** Người dùng hiện tại. Component gọi hook này phải nằm trong <Suspense>. */
export function useViewer(): ViewerInfo {
  return use(useUI().viewerPromise) ?? SIGNED_OUT;
}

/**
 * `matchesQuery` lọc danh sách của trang đang mở. Hàm thuần nên nó **ở `@/shared/utils/search`** cạnh
 * `normalizeSearchText` (một nguồn chuẩn hoá duy nhất, dùng chung với hộp thoại Ctrl+K) và có test
 * ở `search.test.ts` — trước T023 nó nằm trong file `.tsx` này, chỗ chỉ kiểm được bằng cách render
 * cả component. T024 đã thêm project `jsdom` cho `*.test.tsx`, nhưng chỗ của nó vẫn là `domain/`:
 * logic thuần kiểm ở `.test.ts` chạy ở `node` (nhanh, không cần DOM), `.test.tsx` để dành cho nối
 * dây và hành vi khi render thật.
 *
 * Re-export ở đây dưới **đúng tên cũ** nên 9 file `features/` đang
 * `import { matchesQuery } from "@/shared/components/layout/ui-context"` không phải sửa dòng nào — cùng
 * khuôn mà `create-doc-api.ts` dùng cho `api-envelope.ts` (quyết định D2).
 */
export { matchesQuery } from "@/shared/utils/search";
