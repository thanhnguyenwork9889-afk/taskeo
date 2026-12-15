import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { shiftCalendarWindow } from "@/shared/utils/calendar-window";
import { CALENDAR_DIRECTION_LABEL, CALENDAR_VIEW_LABEL } from "@/shared/constants/labels";
import { control, cx, secondaryButton } from "@/shared/components/ui/styles";
import { calendarHref, CALENDAR_VIEWS } from "../services/calendar-params";
import type { CalendarWindowParams } from "../hooks/use-calendar-events";

// Thanh điều hướng trang Lịch (T021 · P12). **Mọi nút là `<Link>`**, không `onClick` đổi state:
// cửa sổ đang xem nằm hết trong URL nên mỗi nút chỉ là một đường dẫn khác — chia sẻ được, tải
// lại được, mở tab mới được, và nút Lùi của trình duyệt quay về đúng cửa sổ trước.
//
// Thuần trình bày (không hook dữ liệu, không đọc đồng hồ): nhận cửa sổ đang xem từ
// `useCalendarWindow()` ở `calendar-view.tsx`.

const stepButton = cx(secondaryButton, "px-3");
const viewButton = cx(control, "inline-flex items-center justify-center px-4 text-sm font-medium");

/**
 * Trước / Sau / Hôm nay + chuyển Tuần ⇄ Tháng.
 *
 * - Trước / Sau: `shiftCalendarWindow` cho ngày neo của cửa sổ liền kề (tuần ±7 ngày, tháng ±1
 *   tháng có kẹp ngày cuối tháng), rồi ghi ngày neo đó vào `?date=`;
 * - Hôm nay: `date: null` → URL **không** có `?date=`, nên tải lại lúc nào cũng ra hôm nay thật
 *   của thiết bị (nếu ghi ngày cụ thể, link "Hôm nay" chia sẻ hôm nay sẽ sai vào ngày mai);
 * - Tuần / Tháng: giữ nguyên `date` đang xem, chỉ đổi cách xem.
 */
export function CalendarToolbar({ view, date, window }: CalendarWindowParams) {
  const direction = CALENDAR_DIRECTION_LABEL[view];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Đổi cửa sổ lịch" className="flex items-center gap-2">
        <Link href={calendarHref({ view, date: shiftCalendarWindow(window, -1).anchor })} aria-label={direction.previous} className={stepButton}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Trước
        </Link>
        <Link href={calendarHref({ view, date: null })} className={secondaryButton}>
          Hôm nay
        </Link>
        <Link href={calendarHref({ view, date: shiftCalendarWindow(window, 1).anchor })} aria-label={direction.next} className={stepButton}>
          Sau
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </nav>
      <nav aria-label="Cách xem lịch" className="inline-flex items-center gap-0.5 rounded-lg border border-[#DDD7EA] bg-white p-0.5">
        {CALENDAR_VIEWS.map((item) => {
          const active = item === view;
          return (
            <Link
              key={item}
              href={calendarHref({ view: item, date })}
              // `"true"`, không phải `"page"`: thanh điều hướng bên đã đánh dấu "Lịch làm việc" là
              // trang hiện tại, mà một trang chỉ nên có đúng một `aria-current="page"`.
              aria-current={active ? "true" : undefined}
              className={cx(viewButton, active ? "bg-brand font-semibold text-white" : "text-[#65517F] hover:bg-brand-faint")}
            >
              {CALENDAR_VIEW_LABEL[item]}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
