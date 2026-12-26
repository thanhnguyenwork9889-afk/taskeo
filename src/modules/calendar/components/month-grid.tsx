// Lưới tháng của trang Lịch: 7 cột × 6 hàng cố định = 42 ô (quyết định D4).

import { CalendarGridFrame, type CalendarGridProps } from "./week-grid";

/**
 * `auto-rows-fr` (`grid-auto-rows: minmax(0, 1fr)`): mọi hàng cao bằng nhau, nên 42 ô luôn bằng nhau và lưới
 * không gợn khi một hàng có nhiều sự kiện hơn hàng khác.
 */
const MONTH_ROWS = "auto-rows-fr";

export function MonthGrid({ cells, byDay }: CalendarGridProps) {
  return <CalendarGridFrame cells={cells} byDay={byDay} size="month" gridClassName={MONTH_ROWS} />;
}
