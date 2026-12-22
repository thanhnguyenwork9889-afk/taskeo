"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { CalendarConnectPrompt } from "@/modules/auth";
import type { CalendarView } from "@/shared/utils/calendar-window";
import { CALENDAR_VIEW_LABEL } from "@/shared/constants/labels";
import { card, cx, secondaryButton } from "@/shared/components/ui/styles";
import { calendarErrorInfo } from "../services/calendar-events-state";
import { CELL_MIN_HEIGHT } from "./day-cell";
import { WeekdayHeader } from "./week-grid";

// Các trạng thái phụ của lưới trang Lịch (T021 · P12): khung chờ, lỗi + Thử lại, cửa sổ trống,
// lời mời cấp quyền Calendar. Khuôn `modules/dashboard/components/today-calendar-states.tsx`.
//
// Mỗi khối tự mang khung (`card`) vì ở trang Lịch chúng đứng thay cả lưới, khác thẻ Tổng quan
// (ở đó khung do thẻ chứa quyết định).

/** Số ô khung chờ: khớp số ô `calendarCells` trả về (tuần 7, tháng 6×7 cố định — quyết định D4). */
const SKELETON_CELLS = { week: 7, month: 42 } as const;

/** Khối chữ giữa thẻ (lỗi / lời mời), cao bằng khoảng một lưới tuần để trang không co lại. */
const blockCard = cx(card, "flex min-h-[18rem] flex-col items-center justify-center p-5 text-center");

/**
 * Khung chờ lưới: dùng lại hàng nhãn thứ thật (`WeekdayHeader`) rồi vẽ các ô xám cùng chiều cao
 * ô thật (`CELL_MIN_HEIGHT` của `day-cell.tsx`, một hằng duy nhất nên lưới không giật chiều cao
 * lúc dữ liệu về). Không dùng `CalendarGridFrame` vì nó cần `cells` — lúc này chưa biết sự kiện
 * nhưng cửa sổ thì đã biết, nên số ô là số thật của cách xem.
 *
 * Hàng nhãn thứ ở đây là `decorative`: cả vùng đã có `role="status"` + `aria-label`, nếu hàng
 * nhãn còn đọc được thì trình đọc màn hình đọc thêm "Thứ Hai…Chủ nhật" mỗi lần khung chờ hiện.
 */
export function CalendarGridSkeleton({ view }: { view: CalendarView }) {
  if (view === "day") return <DaySkeleton />;
  return (
    <div role="status" aria-label={`Đang tải lịch ${CALENDAR_VIEW_LABEL[view].toLowerCase()}`} className={cx(card, "overflow-hidden")}>
      <WeekdayHeader decorative />
      <div className="grid grid-cols-7 gap-px border-t border-line bg-line" aria-hidden>
        {Array.from({ length: SKELETON_CELLS[view] }, (_, index) => (
          <div key={index} className={cx("flex flex-col gap-1.5 bg-white p-1 sm:p-1.5", CELL_MIN_HEIGHT[view])}>
            <span className="h-6 w-6 animate-pulse rounded-full bg-brand-faint" />
            <span className="h-4 animate-pulse rounded bg-brand-faint" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Khung chờ cách xem theo ngày (T087): một thẻ với vài dòng xám, không có hàng nhãn thứ. */
function DaySkeleton() {
  return (
    <div role="status" aria-label={`Đang tải lịch ${CALENDAR_VIEW_LABEL.day.toLowerCase()}`} className={cx(card, "space-y-3 p-5")}>
      <div aria-hidden className="space-y-3">
        {[0, 1, 2].map((index) => (
          <span key={index} className="block h-9 animate-pulse rounded bg-brand-faint" />
        ))}
      </div>
    </div>
  );
}

interface CalendarRangeErrorProps {
  onRetry: () => void;
  retrying: boolean;
  /** Lỗi từ query; quyết định câu giải thích và có hiện nút "Thử lại" hay không. */
  error?: unknown;
}

/** Không tải được cửa sổ lịch. Lỗi mạng / 5xx có nút "Thử lại"; 4xx (vd. 401 hết phiên) thì không. */
export function CalendarRangeError({ onRetry, retrying, error }: CalendarRangeErrorProps) {
  const { message, canRetry } = calendarErrorInfo(error);
  return (
    <div role="alert" className={blockCard}>
      <AlertTriangle className="mb-3 h-8 w-8 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tải được lịch từ Google Calendar</p>
      <p className={cx("mt-2 max-w-sm text-sm leading-6 text-muted", canRetry && "mb-5")}>{message}</p>
      {canRetry && (
        <button type="button" onClick={onRetry} disabled={retrying} className={cx(secondaryButton, "disabled:cursor-wait disabled:opacity-60")}>
          <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
          {retrying ? "Đang thử lại…" : "Thử lại"}
        </button>
      )}
    </div>
  );
}

/**
 * Câu cho cửa sổ không có sự kiện nào; đứng **dưới lưới rỗng**, không thay lưới.
 *
 * Ở lại đây, không về `shared/constants/labels.ts`: đây là câu văn của riêng một trạng thái trên trang
 * Lịch, không phải nhãn của giá trị `CalendarView` (nhãn đó là `CALENDAR_VIEW_LABEL`).
 */
const EMPTY_WINDOW_MESSAGE: Record<CalendarView, string> = {
  day: "Không có sự kiện nào trong ngày này.",
  week: "Không có sự kiện nào trong tuần này.",
  month: "Không có sự kiện nào trong tháng này.",
};

/**
 * Cửa sổ trống. Quyết định: **vẫn vẽ lưới** (mọi ô rỗng) và chỉ thêm một dòng chữ nhẹ bên dưới,
 * chứ không thay lưới bằng một khối chữ — lưới rỗng tự là thông tin (người dùng thấy đang ở
 * đúng tuần / tháng nào, ô nào là hôm nay) và chiều cao trang không nhảy khi cửa sổ có sự kiện
 * trở lại. Đây chỉ là phần chữ; lưới do `calendar-view.tsx` vẽ như trạng thái `"list"`.
 */
export function CalendarEmptyNote({ view }: { view: CalendarView }) {
  return <p className="text-xs text-muted">{EMPTY_WINDOW_MESSAGE[view]}</p>;
}

const CONNECT_TITLE = "Kết nối Google Calendar để xem lịch tuần và lịch tháng";
const CONNECT_DESCRIPTION =
  "Taskeo chỉ đọc lịch của bạn (calendar.readonly), không tạo và không sửa sự kiện. Sau khi cấp quyền, bạn quay lại đúng cửa sổ lịch đang xem.";

/** Lời mời cấp quyền Calendar, câu chữ riêng của trang Lịch (câu mặc định nói "lịch hôm nay"). */
export function CalendarPageConnectPrompt() {
  return (
    <div className={cx(card, "flex min-h-[18rem] flex-col p-5")}>
      <CalendarConnectPrompt title={CONNECT_TITLE} description={CONNECT_DESCRIPTION} />
    </div>
  );
}
