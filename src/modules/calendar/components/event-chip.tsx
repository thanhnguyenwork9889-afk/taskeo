// Một sự kiện bên trong ô ngày của lưới tuần / tháng (T021 · P11).
//
// Thuần trình bày: chỉ nhận `event`, không hook dữ liệu, không đọc đồng hồ. Mọi quyết định
// (sự kiện nào thuộc ô nào, cắt còn mấy cái) đã nằm ở `modules/calendar/services/calendar-grid.ts`.
//
// Vì sao không dùng lại `EventList` của thẻ Tổng quan (quyết định D6): nó là danh sách dọc có
// cột giờ cố định 44 px, không nhét được vào ô lưới rộng ~50 px trên mobile. Ở đây lấy lại
// *giọng thị giác* của nó (vạch màu trái + nền `color-mix` nhạt) nhưng gói vào một dòng duy
// nhất, cỡ chữ nhỏ hơn.
//
// Chip có `htmlLink` (URL Google Calendar đã kiểm ở `safeCalendarLink`, T087) là liên kết mở sự kiện trên
// Google Calendar ở tab mới; không có `htmlLink` (dữ liệu mẫu) thì là `div` thường, không bấm được (đừng cho
// vào thứ tự tab một thứ không làm gì).

import { cx } from "@/shared/components/ui/styles";
import { eventTimeLabel } from "@/shared/utils/calendar-events";
import type { CalendarCellEvent } from "../services/calendar-grid";

interface EventChipProps {
  event: CalendarCellEvent;
  /** `large`: cách xem theo ngày, chữ to hơn và xuống dòng thay vì cắt. */
  size?: "cell" | "large";
}

/** Nội dung `title` để hover đọc được phần đã bị `truncate`: giờ · tiêu đề · địa điểm. */
function chipTooltip(event: CalendarCellEvent): string {
  return [eventTimeLabel(event), event.title, event.subtitle].filter((part) => part !== "").join(" · ");
}

/**
 * Chip một dòng: vạch màu trái theo `event.color`, nền cùng màu pha rất nhạt, nhãn giờ
 * (`eventTimeLabel`) rồi tiêu đề, cắt bằng `truncate`. Toàn bộ nội dung đầy đủ nằm ở `title`.
 *
 * Màu đi qua `style` chứ không qua class: `event.color` là giá trị dữ liệu (bảng
 * `EVENT_COLORS`), Tailwind không sinh được class cho nó lúc build.
 */
export function EventChip({ event, size = "cell" }: EventChipProps) {
  const time = eventTimeLabel(event);
  const className = cx(
    "block rounded-r border-l-[3px]",
    size === "cell" ? "truncate px-1 py-0.5 text-[11px] leading-4" : "px-3 py-2 text-sm leading-5",
    event.htmlLink && "hover:brightness-95 focus-visible:outline-2 focus-visible:outline-brand",
  );
  const style = { borderColor: event.color, background: `color-mix(in srgb, ${event.color} 7%, white)` };
  const content = (
    <>
      {time === "" ? null : <span className="font-medium">{time} </span>}
      {event.title}
      {size === "large" && event.subtitle ? <span className="block text-xs text-muted">{event.subtitle}</span> : null}
    </>
  );
  if (!event.htmlLink) {
    return (
      <div title={chipTooltip(event)} className={className} style={style}>
        {content}
      </div>
    );
  }
  return (
    <a
      href={event.htmlLink}
      target="_blank"
      rel="noopener noreferrer"
      title={chipTooltip(event)}
      aria-label={`${chipTooltip(event)} (mở trên Google Calendar, tab mới)`}
      className={className}
      style={style}
    >
      {content}
    </a>
  );
}
