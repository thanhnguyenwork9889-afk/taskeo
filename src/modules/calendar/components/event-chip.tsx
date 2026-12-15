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
// Chip **không bấm được**: mở sự kiện trên Google Calendar ngoài phạm vi T021, nên nó là `div`
// chứ không phải `button` rỗng chức năng (đừng cho vào thứ tự tab một thứ không làm gì).

import { ALL_DAY_LABEL } from "@/shared/utils/calendar-events";
import type { CalendarRangeEvent } from "@/shared/types/types";

interface EventChipProps {
  event: CalendarRangeEvent;
}

/**
 * Nhãn giờ của chip: sự kiện cả ngày in nhãn "Cả ngày" (`start` của nó đã là nhãn, nhưng dữ
 * liệu mẫu / sự kiện thiếu mốc có thể rỗng nên có đường lùi), sự kiện có giờ in giờ bắt đầu.
 * Giờ kết thúc không in: ô lưới chỉ có một dòng.
 */
function chipTime(event: CalendarRangeEvent): string {
  if (event.allDay === true) return event.start || ALL_DAY_LABEL;
  return event.start;
}

/** Nội dung `title` để hover đọc được phần đã bị `truncate`: giờ · tiêu đề · địa điểm. */
function chipTooltip(event: CalendarRangeEvent): string {
  return [chipTime(event), event.title, event.subtitle].filter((part) => part !== "").join(" · ");
}

/**
 * Chip một dòng: vạch màu trái theo `event.color`, nền cùng màu pha rất nhạt, giờ bắt đầu
 * (hoặc "Cả ngày") rồi tiêu đề, cắt bằng `truncate`. Toàn bộ nội dung đầy đủ nằm ở `title`.
 *
 * Màu đi qua `style` chứ không qua class: `event.color` là giá trị dữ liệu (bảng
 * `EVENT_COLORS`), Tailwind không sinh được class cho nó lúc build.
 */
export function EventChip({ event }: EventChipProps) {
  const time = chipTime(event);
  return (
    <div
      title={chipTooltip(event)}
      className="truncate rounded-r border-l-[3px] px-1 py-0.5 text-[11px] leading-4"
      style={{ borderColor: event.color, background: `color-mix(in srgb, ${event.color} 7%, white)` }}
    >
      {time === "" ? null : <span className="font-medium">{time} </span>}
      {event.title}
    </div>
  );
}
