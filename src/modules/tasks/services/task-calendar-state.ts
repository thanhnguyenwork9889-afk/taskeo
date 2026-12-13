import type { ISODate } from "@/shared/types/types";

// Chọn cách hiển thị công tắc "Đẩy hạn chót lên Google Calendar" trong drawer công việc (T030 · P6).
// Hàm thuần để test ở project `node`; phần nối dây (form, request, toast) test ở `task-drawer.hook.test.tsx`.

/**
 * - `connect`: configured chưa cấp `calendar.events` → form kết nối thay cho công tắc.
 * - `no_due`: configured, công việc chưa có hạn chót → công tắc bị khoá kèm câu "Đặt hạn chót trước".
 * - `pending`: đang chờ server tạo / xoá sự kiện → công tắc bị khoá.
 * - `ready`: bấm được.
 */
export type TaskCalendarControl = "connect" | "no_due" | "pending" | "ready";

export interface TaskCalendarControlInput {
  isDemo: boolean;
  /** `ViewerInfo.calendarEventsConnected`. */
  eventsConnected: boolean;
  dueDate: ISODate | null;
  /** Đang gửi PUT / DELETE lịch. */
  pending: boolean;
}

/**
 * Thứ tự ưu tiên: demo luôn `ready` (chỉ lưu cờ cục bộ, không cần quyền / hạn chót — quyết định đã
 * chốt: khoá "chưa có hạn chót" chỉ áp ở configured) → chưa cấp quyền → chưa có hạn chót → đang gửi.
 * Chưa cấp quyền đứng trước chưa có hạn chót: đặt hạn chót xong vẫn phải kết nối, nên mời kết nối trước.
 */
export function taskCalendarControl({ isDemo, eventsConnected, dueDate, pending }: TaskCalendarControlInput): TaskCalendarControl {
  if (isDemo) return "ready";
  if (!eventsConnected) return "connect";
  if (dueDate === null) return "no_due";
  return pending ? "pending" : "ready";
}
