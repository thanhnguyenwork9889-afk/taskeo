import { describe, expect, it } from "vitest";
import type { CalendarView } from "@/shared/utils/calendar-window";
import {
  CALENDAR_CURRENT_WINDOW_TITLE,
  type CalendarUrlParams,
  calendarHref,
  calendarPageTitle,
  parseCalendarDateParam,
  parseCalendarViewParam,
} from "./calendar-params";

/**
 * Đầu vào ác ý / ký tự lạ trong `?view=` và `?date=`: parser phải về mặc định, tiêu đề phải vẫn
 * là một trong các chuỗi cố định, và `calendarHref` phải encode — giá trị thô của người dùng
 * không bao giờ ra tới `<title>` hay tới một tham số thứ hai trong URL.
 */
const HOSTILE_PARAMS: Array<[label: string, value: string]> = [
  ["thử thoát khỏi thẻ title", "</title><script>alert(1)</script>"],
  ["null byte dính đuôi", "2026-11-10\u0000"],
  ["zero-width space ở đầu (trim() không bỏ ký tự này)", "​2026-11-10"],
  ["chuỗi rất dài", "9".repeat(10000)],
  ["thử chèn thêm tham số", "2026-11-10&view=month"],
];

/** Ngày neo dùng xuyên suốt: thứ Ba 10/11/2026, nằm trong tuần 09/11 – 15/11/2026. */
const ANCHOR = "2026-11-10";

/** Tiêu đề của tuần chứa `ANCHOR`. */
const ANCHOR_WEEK_TITLE = "Tuần 09/11 – 15/11/2026";

/** Truy vấn `?x=` của một href, đọc đúng cách client đọc (`useSearchParams().getAll`). */
function hrefParams(href: string, key: string): string[] {
  return new URL(href, "http://x").searchParams.getAll(key);
}

describe("parseCalendarViewParam", () => {
  it.each<[string | string[], CalendarView]>([
    ["week", "week"],
    ["month", "month"],
    [["week"], "week"],
    [["month"], "month"],
  ])("nhận đúng cách xem %s", (value, expected) => {
    expect(parseCalendarViewParam(value)).toBe(expected);
  });

  it.each<[string, string | string[] | null | undefined]>([
    ["undefined", undefined],
    ["null", null],
    ["chuỗi rỗng", ""],
    ["chỉ có khoảng trắng", "  "],
    ["viết hoa (phân biệt hoa thường)", "Month"],
    ["viết hoa hết", "WEEK"],
    ["giá trị lạ", "year"],
    ["cách xem hoa", "DAY"],
    ["mảng rỗng", []],
    ["mảng hai cách xem khác nhau", ["week", "month"]],
    ["mảng lặp cùng một cách xem", ["month", "month"]],
    ["mảng một phần tử không hợp lệ", ["year"]],
  ])("%s → mặc định week", (_label, value) => {
    expect(parseCalendarViewParam(value)).toBe("week");
  });

  it("cắt khoảng trắng hai đầu trước khi kiểm", () => {
    expect(parseCalendarViewParam(" month ")).toBe("month");
    expect(parseCalendarViewParam(["  month  "])).toBe("month");
  });

  it.each(HOSTILE_PARAMS)("đầu vào ác ý (%s) → mặc định week", (_label, value) => {
    expect(parseCalendarViewParam(value)).toBe("week");
  });
});

describe("parseCalendarDateParam", () => {
  it.each<[string, string | string[]]>([
    ["chuỗi", ANCHOR],
    ["mảng một phần tử", [ANCHOR]],
    ["chuỗi có khoảng trắng hai đầu", ` ${ANCHOR} `],
    ["mảng một phần tử có khoảng trắng", [` ${ANCHOR} `]],
  ])("ngày hợp lệ dạng %s → chính ngày đó", (_label, value) => {
    expect(parseCalendarDateParam(value)).toBe(ANCHOR);
  });

  it.each<[string, string]>([
    ["29/02 năm nhuận", "2028-02-29"],
    ["biên năm nhỏ nhất", "1900-01-01"],
    ["biên năm lớn nhất", "2100-12-31"],
    ["ngày cuối năm", "2026-12-31"],
  ])("%s hợp lệ", (_label, value) => {
    expect(parseCalendarDateParam(value)).toBe(value);
  });

  it.each<[string, string | string[] | null | undefined]>([
    ["undefined", undefined],
    ["null", null],
    ["chuỗi rỗng", ""],
    ["chỉ có khoảng trắng", "  "],
    ["tháng / ngày tràn", "2026-13-40"],
    ["ngày không tồn tại", "2026-02-30"],
    ["29/02 năm không nhuận", "2026-02-29"],
    ["không đệm 0", "2026-2-3"],
    ["năm hai chữ số", "26-01-01"],
    ["kèm cả giờ", "2026-11-10T00:00:00.000Z"],
    ["chữ tiếng Việt", "hôm nay"],
    ["trước khoảng năm", "1899-12-31"],
    ["sau khoảng năm", "2101-01-01"],
    ["mảng rỗng", []],
    ["mảng hai phần tử rác", ["a", "b"]],
    ["mảng hai ngày hợp lệ (gửi lặp)", ["2026-11-10", "2026-11-11"]],
    ["mảng lặp cùng một ngày", ["2026-11-10", "2026-11-10"]],
  ])("%s → null", (_label, value) => {
    expect(parseCalendarDateParam(value)).toBeNull();
  });

  it.each(HOSTILE_PARAMS)("đầu vào ác ý (%s) → null", (_label, value) => {
    expect(parseCalendarDateParam(value)).toBeNull();
  });
});

describe("calendarPageTitle", () => {
  it.each<[CalendarUrlParams, string]>([
    [{ view: "week", date: null }, "Lịch tuần này"],
    [{ view: "month", date: null }, "Lịch tháng này"],
    [{ view: "week", date: ANCHOR }, ANCHOR_WEEK_TITLE],
    [{ view: "month", date: ANCHOR }, "Tháng 11/2026"],
  ])("$0 → %s", (params, expected) => {
    expect(calendarPageTitle(params)).toBe(expected);
  });

  it("không có ngày neo thì tiêu đề là hằng số đã export (dùng chung với <h1>)", () => {
    expect(CALENDAR_CURRENT_WINDOW_TITLE).toEqual({ day: "Lịch hôm nay", week: "Lịch tuần này", month: "Lịch tháng này" });
  });

  it("tuần vắt qua hai tháng trong cùng năm: tháng đủ rõ nên chỉ đuôi mới có năm", () => {
    // Thứ Hai 30/11/2026 → Chủ nhật 06/12/2026.
    expect(calendarPageTitle({ view: "week", date: "2026-12-02" })).toBe("Tuần 30/11 – 06/12/2026");
  });

  it("tuần vắt qua hai năm: cả hai đầu đều nêu năm để không đọc nhầm", () => {
    // Thứ Hai 28/12/2026 → Chủ nhật 03/01/2027.
    expect(calendarPageTitle({ view: "week", date: "2026-12-30" })).toBe("Tuần 28/12/2026 – 03/01/2027");
    expect(calendarPageTitle({ view: "week", date: "2027-01-01" })).toBe("Tuần 28/12/2026 – 03/01/2027");
  });

  it("dùng en dash (–) chứ không phải dấu trừ (-) làm dấu nối", () => {
    expect(calendarPageTitle({ view: "week", date: ANCHOR })).toContain(" – ");
    expect(calendarPageTitle({ view: "week", date: ANCHOR })).not.toContain(" - ");
  });

  it("mọi ngày trong cùng một tuần ra cùng một tiêu đề", () => {
    const week = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    const titles = new Set(week.map((date) => calendarPageTitle({ view: "week", date })));
    expect([...titles]).toEqual([ANCHOR_WEEK_TITLE]);
  });

  it("ngày liền trước / liền sau tuần đó ra tiêu đề khác", () => {
    expect(calendarPageTitle({ view: "week", date: "2026-11-08" })).toBe("Tuần 02/11 – 08/11/2026");
    expect(calendarPageTitle({ view: "week", date: "2026-11-16" })).toBe("Tuần 16/11 – 22/11/2026");
  });

  it("chế độ tháng: mọi ngày trong cùng một tháng ra cùng một tiêu đề", () => {
    const month = Array.from({ length: 30 }, (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`);
    const titles = new Set(month.map((date) => calendarPageTitle({ view: "month", date })));
    expect([...titles]).toEqual(["Tháng 11/2026"]);
  });

  it("chế độ tháng lấy tháng của ngày neo, không lấy tháng của ô đầu lưới", () => {
    // Lưới tháng 11/2026 bắt đầu từ 26/10, nhưng tiêu đề vẫn phải là tháng 11.
    expect(calendarPageTitle({ view: "month", date: "2026-11-01" })).toBe("Tháng 11/2026");
    expect(calendarPageTitle({ view: "month", date: "2026-01-31" })).toBe("Tháng 01/2026");
  });

  it.each(HOSTILE_PARAMS)(
    "ngày không đọc được (%s) → tiêu đề cửa sổ hiện tại, không chứa giá trị thô",
    (_label, value) => {
      expect(calendarPageTitle({ view: "week", date: value })).toBe("Lịch tuần này");
      expect(calendarPageTitle({ view: "month", date: value })).toBe("Lịch tháng này");
    },
  );
});

/**
 * Bất biến chống lệch `<title>` / `<h1>` (quyết định D5): `generateMetadata` ở server nhận
 * `?view=` / `?date=` dạng `string | string[]`, còn view ở client nhận `string[]` từ
 * `useSearchParams().getAll`. Cùng một URL phải ra **cùng một tiêu đề** ở hai bên, nên hai dạng
 * đầu vào (chuỗi và mảng một phần tử) không được cho kết quả khác nhau — kể cả khi URL rác.
 */
describe("bất biến server / client: cùng URL ra cùng tiêu đề", () => {
  const titleFromRaw = (view: string | string[], date: string | string[]) =>
    calendarPageTitle({ view: parseCalendarViewParam(view), date: parseCalendarDateParam(date) });

  it.each<[view: string, date: string, expected: string]>([
    ["week", ANCHOR, ANCHOR_WEEK_TITLE],
    ["month", ANCHOR, "Tháng 11/2026"],
    ["month", "2026-12-30", "Tháng 12/2026"],
    ["week", "2026-12-30", "Tuần 28/12/2026 – 03/01/2027"],
    ["year", "2026-13-40", "Lịch tuần này"],
    ["Month", "", "Lịch tuần này"],
  ])("?view=%s&date=%s: chuỗi và mảng một phần tử ra cùng %s", (view, date, expected) => {
    expect(titleFromRaw(view, date)).toBe(expected);
    expect(titleFromRaw([view], [date])).toBe(expected);
  });

  it("tham số gửi lặp: server thấy mảng nhiều phần tử, client cũng vậy → cùng về mặc định", () => {
    expect(titleFromRaw(["week", "month"], [ANCHOR, "2026-12-30"])).toBe("Lịch tuần này");
  });
});

describe("calendarHref", () => {
  it.each<[CalendarUrlParams, string]>([
    [{ view: "week", date: null }, "/calendar"],
    [{ view: "month", date: null }, "/calendar?view=month"],
    [{ view: "week", date: ANCHOR }, "/calendar?date=2026-11-10"],
    [{ view: "month", date: ANCHOR }, "/calendar?view=month&date=2026-11-10"],
  ])("$0 → %s", (params, expected) => {
    expect(calendarHref(params)).toBe(expected);
  });

  it("không có ngày neo thì URL không mang ?date= (nút Hôm nay)", () => {
    expect(hrefParams(calendarHref({ view: "week", date: null }), "date")).toEqual([]);
    expect(hrefParams(calendarHref({ view: "month", date: null }), "date")).toEqual([]);
  });

  it("hai cách xem của cùng một ngày ra hai URL khác nhau (nút Tuần / Tháng)", () => {
    expect(calendarHref({ view: "week", date: ANCHOR })).not.toBe(calendarHref({ view: "month", date: ANCHOR }));
  });

  it.each<CalendarUrlParams>([
    { view: "week", date: null },
    { view: "month", date: null },
    { view: "week", date: ANCHOR },
    { view: "month", date: ANCHOR },
  ])("$view / $date: parser đọc lại URL ra đúng cửa sổ đã dựng", (params) => {
    const href = calendarHref(params);
    expect(parseCalendarViewParam(hrefParams(href, "view"))).toBe(params.view);
    expect(parseCalendarDateParam(hrefParams(href, "date"))).toBe(params.date);
  });

  it.each(HOSTILE_PARAMS)("ngày rác (%s) được encode, không chèn thêm tham số", (_label, value) => {
    const href = calendarHref({ view: "week", date: value });
    expect(hrefParams(href, "view")).toEqual([]);
    expect(hrefParams(href, "date")).toEqual([value]);
    expect(parseCalendarDateParam(hrefParams(href, "date"))).toBeNull();
  });

  it("ký tự cần encode được thoát trong chuỗi href", () => {
    expect(calendarHref({ view: "month", date: "2026-11-10&view=week" })).toBe(
      "/calendar?view=month&date=2026-11-10%26view%3Dweek",
    );
  });

  it("khoảng trắng trong ngày không làm vỡ URL", () => {
    const href = calendarHref({ view: "week", date: "2026 11 10" });
    expect(href).toBe("/calendar?date=2026+11+10");
    expect(hrefParams(href, "date")).toEqual(["2026 11 10"]);
  });
});
