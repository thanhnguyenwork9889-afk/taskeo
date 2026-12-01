// Lưới tháng của trang Lịch (T021 · P11): 7 cột × **6 hàng cố định** = 42 ô (quyết định D4).
//
// Hàng nhãn thứ, đường kẻ và khung thẻ dùng chung với lưới tuần (`CalendarGridFrame` trong
// `week-grid.tsx`) — chỉ khác chiều cao ô và cách căn hàng. Thuần trình bày, không hook dữ liệu.

import { CalendarGridFrame, type CalendarGridProps } from "./week-grid";

/**
 * `auto-rows-fr` (`grid-auto-rows: minmax(0, 1fr)`): **mọi hàng cao bằng nhau**, nên 42 ô luôn
 * bằng nhau và lưới không gợn khi một hàng có nhiều sự kiện hơn hàng khác. Số hàng do số ô
 * quyết định: `calendarCells` của cửa sổ tháng luôn trả đúng 42 ô nên luôn ra 6 hàng, kể cả
 * tháng 2 bắt đầu đúng thứ Hai (hàng cuối toàn ngày tràn, vẽ mờ) — chiều cao trang không nhảy
 * giữa tháng 5 hàng và tháng 6 hàng.
 */
const MONTH_ROWS = "auto-rows-fr";

export function MonthGrid({ cells, byDay }: CalendarGridProps) {
  return <CalendarGridFrame cells={cells} byDay={byDay} size="month" gridClassName={MONTH_ROWS} />;
}
