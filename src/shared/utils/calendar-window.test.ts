import { afterEach, describe, expect, it } from "vitest";
import {
  CALENDAR_RANGE_MAX_DAYS,
  WEEK_START_DAY,
  addIsoDays,
  calendarWindow,
  isoDaysBetween,
  isoWeekday,
  shiftCalendarWindow,
  startOfWeek,
} from "./calendar-window";

/** Tuần đã ghim thứ: 30/11/2026 là thứ Hai, 06/12/2026 là Chủ nhật cùng tuần đó. */
const MONDAY = "2026-11-30";
const WEEK_FROM_MONDAY = [
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
  "2026-12-06",
];

describe("WEEK_START_DAY", () => {
  it("là thứ Hai", () => {
    expect(WEEK_START_DAY).toBe(1);
  });
});

describe("CALENDAR_RANGE_MAX_DAYS", () => {
  it("bằng đúng một lưới tháng 6×7", () => {
    expect(CALENDAR_RANGE_MAX_DAYS).toBe(42);
  });
});

describe("isoWeekday", () => {
  it("đánh số 1 = thứ Hai … 7 = Chủ nhật", () => {
    expect(WEEK_FROM_MONDAY.map(isoWeekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("đúng với các ngày đã ghim ở tháng / năm khác", () => {
    expect(isoWeekday("2026-01-01")).toBe(4); // thứ Năm
    expect(isoWeekday("2026-01-31")).toBe(6); // thứ Bảy
    expect(isoWeekday("2026-02-01")).toBe(7); // Chủ nhật
    expect(isoWeekday("2026-06-01")).toBe(1); // thứ Hai
    expect(isoWeekday("2028-02-29")).toBe(2); // thứ Ba (năm nhuận)
  });

  it("trả 0 cho chuỗi không phải YYYY-MM-DD", () => {
    expect(isoWeekday("")).toBe(0);
    expect(isoWeekday("   ")).toBe(0);
    expect(isoWeekday("hôm nay")).toBe(0);
    expect(isoWeekday("2026-1-1")).toBe(0);
    expect(isoWeekday("2026-11-30T00:00:00Z")).toBe(0);
  });
});

describe("startOfWeek", () => {
  it("mọi thứ trong tuần đều về cùng một thứ Hai", () => {
    for (const date of WEEK_FROM_MONDAY) {
      expect(startOfWeek(date)).toBe(MONDAY);
    }
  });

  it("Chủ nhật lùi 6 ngày, không tiến 1 ngày", () => {
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30");
    expect(startOfWeek("2026-02-01")).toBe("2026-01-26");
    expect(isoWeekday(startOfWeek("2026-12-06"))).toBe(WEEK_START_DAY);
  });

  it("thứ Hai là điểm bất động", () => {
    expect(startOfWeek(MONDAY)).toBe(MONDAY);
    expect(startOfWeek("2026-06-01")).toBe("2026-06-01");
  });

  it("lùi qua biên tháng và biên năm", () => {
    expect(startOfWeek("2026-01-01")).toBe("2025-12-29");
    expect(startOfWeek("2026-03-01")).toBe("2026-02-23");
  });

  it("trả nguyên chuỗi khi đầu vào không đọc được", () => {
    expect(startOfWeek("hôm nay")).toBe("hôm nay");
    expect(startOfWeek("")).toBe("");
  });
});

describe("calendarWindow · tuần", () => {
  it("đúng 7 ngày, bắt đầu từ thứ Hai, chứa anchor", () => {
    for (const anchor of WEEK_FROM_MONDAY) {
      const window = calendarWindow("week", anchor);
      expect(window.view).toBe("week");
      expect(window.anchor).toBe(anchor);
      expect(window.from).toBe(MONDAY);
      expect(window.to).toBe("2026-12-06");
      expect(isoDaysBetween(window.from, window.to)).toBe(6);
      expect(isoWeekday(window.from)).toBe(WEEK_START_DAY);
      expect(window.from <= anchor && anchor <= window.to).toBe(true);
    }
  });

  it("vắt qua biên năm", () => {
    expect(calendarWindow("week", "2026-12-31")).toEqual({
      view: "week",
      anchor: "2026-12-31",
      from: "2026-12-28",
      to: "2027-01-03",
    });
  });
});

/** Ngày 1 và ngày cuối của tháng chứa `anchor`, tính độc lập với code đang kiểm. */
function monthBounds(anchor: string): { first: string; last: string } {
  const [year, month] = anchor.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return { first: `${year}-${pad(month)}-01`, last: `${year}-${pad(month)}-${pad(lastDay)}` };
}

describe("calendarWindow · tháng", () => {
  const anchors = [
    "2026-11-15", // tháng 11/2026: ngày 1 là Chủ nhật
    "2026-02-10", // tháng 2/2026: 28 ngày, ngày 1 là Chủ nhật
    "2026-06-18", // tháng 6/2026: ngày 1 đúng thứ Hai → có một hàng toàn ngày tràn
    "2026-03-01", // tháng 31 ngày, ngày 1 là Chủ nhật
    "2028-02-29", // tháng 2 năm nhuận
    "2026-12-31", // tháng cuối năm
    "2026-01-01", // tháng đầu năm
  ];

  it("luôn đúng 42 ngày và bắt đầu từ thứ Hai", () => {
    for (const anchor of anchors) {
      const window = calendarWindow("month", anchor);
      expect(isoWeekday(window.from)).toBe(WEEK_START_DAY);
      expect(isoDaysBetween(window.from, window.to)).toBe(CALENDAR_RANGE_MAX_DAYS - 1);
    }
  });

  it("chứa cả ngày 1 và ngày cuối của tháng chứa anchor", () => {
    for (const anchor of anchors) {
      const { first, last } = monthBounds(anchor);
      const window = calendarWindow("month", anchor);
      expect(window.from).toBe(startOfWeek(first));
      expect(window.from <= first).toBe(true);
      expect(last <= window.to).toBe(true);
    }
  });

  it("ghim cửa sổ của vài tháng tiêu biểu", () => {
    expect(calendarWindow("month", "2026-11-15")).toEqual({
      view: "month",
      anchor: "2026-11-15",
      from: "2026-10-26",
      to: "2026-12-06",
    });
    // Tháng 2/2026 bắt đầu Chủ nhật: cửa sổ tràn sang 08/03.
    expect(calendarWindow("month", "2026-02-10").from).toBe("2026-01-26");
    expect(calendarWindow("month", "2026-02-10").to).toBe("2026-03-08");
    // Tháng 6/2026 bắt đầu đúng thứ Hai: hàng cuối (06–12/07) toàn ngày tràn.
    expect(calendarWindow("month", "2026-06-18").from).toBe("2026-06-01");
    expect(calendarWindow("month", "2026-06-18").to).toBe("2026-07-12");
    // Tháng 3/2026: 31 ngày, bắt đầu Chủ nhật.
    expect(calendarWindow("month", "2026-03-01").from).toBe("2026-02-23");
    expect(calendarWindow("month", "2026-03-01").to).toBe("2026-04-05");
  });

  it("mọi ngày trong cùng một tháng cho cùng một cửa sổ", () => {
    const first = calendarWindow("month", "2026-11-01");
    for (const day of ["2026-11-02", "2026-11-15", "2026-11-30"]) {
      expect(calendarWindow("month", day).from).toBe(first.from);
      expect(calendarWindow("month", day).to).toBe(first.to);
    }
  });
});

describe("shiftCalendarWindow · tuần", () => {
  it("dịch anchor 7 ngày, qua biên năm", () => {
    const window = calendarWindow("week", "2026-12-31");
    const next = shiftCalendarWindow(window, 1);
    expect(next).toEqual({
      view: "week",
      anchor: "2027-01-07",
      from: "2027-01-04",
      to: "2027-01-10",
    });
    const previous = shiftCalendarWindow(window, -1);
    expect(previous.anchor).toBe("2026-12-24");
    expect(previous.from).toBe("2026-12-21");
  });

  it("đi tiếp rồi lùi lại về đúng cửa sổ ban đầu", () => {
    const window = calendarWindow("week", "2026-11-30");
    expect(shiftCalendarWindow(shiftCalendarWindow(window, 1), -1)).toEqual(window);
    expect(shiftCalendarWindow(shiftCalendarWindow(window, -1), 1)).toEqual(window);
  });
});

describe("shiftCalendarWindow · tháng", () => {
  it("dịch một tháng, qua biên năm cả hai chiều", () => {
    const december = calendarWindow("month", "2025-12-15");
    const january = shiftCalendarWindow(december, 1);
    expect(january.anchor).toBe("2026-01-15");
    expect(january).toEqual(calendarWindow("month", "2026-01-15"));
    expect(shiftCalendarWindow(january, -1)).toEqual(december);
  });

  it("kẹp về ngày cuối tháng đích", () => {
    expect(shiftCalendarWindow(calendarWindow("month", "2026-01-31"), 1).anchor).toBe("2026-02-28");
    expect(shiftCalendarWindow(calendarWindow("month", "2028-01-31"), 1).anchor).toBe("2028-02-29");
    expect(shiftCalendarWindow(calendarWindow("month", "2026-03-31"), 1).anchor).toBe("2026-04-30");
    expect(shiftCalendarWindow(calendarWindow("month", "2026-03-31"), -1).anchor).toBe("2026-02-28");
    expect(shiftCalendarWindow(calendarWindow("month", "2026-12-31"), 1).anchor).toBe("2027-01-31");
  });

  it("cửa sổ sau khi dịch luôn là cửa sổ 42 ngày của tháng đích", () => {
    let window = calendarWindow("month", "2026-01-31");
    for (let step = 0; step < 14; step += 1) {
      window = shiftCalendarWindow(window, 1);
      expect(isoDaysBetween(window.from, window.to)).toBe(CALENDAR_RANGE_MAX_DAYS - 1);
      expect(isoWeekday(window.from)).toBe(WEEK_START_DAY);
      expect(window).toEqual(calendarWindow("month", window.anchor));
    }
    expect(window.anchor).toBe("2027-03-28");
  });

  it("đi tiếp rồi lùi lại về đúng cửa sổ ban đầu khi không bị kẹp", () => {
    const window = calendarWindow("month", "2026-11-15");
    expect(shiftCalendarWindow(shiftCalendarWindow(window, 1), -1)).toEqual(window);
    expect(shiftCalendarWindow(shiftCalendarWindow(window, -1), 1)).toEqual(window);
  });

  it("không sửa cửa sổ đưa vào", () => {
    const window = Object.freeze(calendarWindow("month", "2026-01-31"));
    const snapshot = { ...window };
    shiftCalendarWindow(window, 1);
    shiftCalendarWindow(window, -1);
    expect({ ...window }).toEqual(snapshot);
  });
});

describe("addIsoDays", () => {
  it("qua biên tháng và biên năm", () => {
    expect(addIsoDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addIsoDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addIsoDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addIsoDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("nhận số âm và số 0", () => {
    expect(addIsoDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addIsoDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addIsoDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addIsoDays("2026-11-30", 0)).toBe("2026-11-30");
    expect(addIsoDays("2026-11-30", -7)).toBe("2026-11-23");
  });

  it("cộng 365 ngày (2026 không nhuận) và 366 ngày (qua 29/02/2028)", () => {
    expect(addIsoDays("2026-01-01", 365)).toBe("2027-01-01");
    expect(addIsoDays("2028-01-01", 366)).toBe("2029-01-01");
    expect(addIsoDays("2026-01-01", -365)).toBe("2025-01-01");
  });

  it("chuẩn hoá ngày tràn tháng theo lệ Date.UTC", () => {
    expect(addIsoDays("2026-02-30", 0)).toBe("2026-03-02");
    expect(addIsoDays("2026-13-01", 0)).toBe("2027-01-01");
  });

  it("không dịch năm hai chữ số sang 19xx", () => {
    expect(addIsoDays("0026-01-01", 1)).toBe("0026-01-02");
  });

  it("trả nguyên chuỗi khi đầu vào không đọc được hoặc days không hữu hạn", () => {
    expect(addIsoDays("hôm nay", 1)).toBe("hôm nay");
    expect(addIsoDays("", 1)).toBe("");
    expect(addIsoDays("2026-1-1", 1)).toBe("2026-1-1");
    expect(addIsoDays("2026-11-30", Number.NaN)).toBe("2026-11-30");
    expect(addIsoDays("2026-11-30", Number.POSITIVE_INFINITY)).toBe("2026-11-30");
    expect(addIsoDays("2026-11-30", 1e15)).toBe("2026-11-30");
  });
});

describe("isoDaysBetween", () => {
  it("0 khi hai mốc trùng nhau", () => {
    expect(isoDaysBetween("2026-11-30", "2026-11-30")).toBe(0);
  });

  it("6 cho một cửa sổ tuần, 41 cho một cửa sổ tháng", () => {
    const week = calendarWindow("week", "2026-11-30");
    expect(isoDaysBetween(week.from, week.to)).toBe(6);
    const month = calendarWindow("month", "2026-11-15");
    expect(isoDaysBetween(month.from, month.to)).toBe(41);
  });

  it("đếm đúng qua biên tháng, biên năm và ngày nhuận", () => {
    expect(isoDaysBetween("2026-01-31", "2026-02-01")).toBe(1);
    expect(isoDaysBetween("2025-12-31", "2026-01-01")).toBe(1);
    expect(isoDaysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(isoDaysBetween("2026-01-01", "2027-01-01")).toBe(365);
  });

  it("âm khi `to` trước `from`", () => {
    expect(isoDaysBetween("2026-12-06", "2026-11-30")).toBe(-6);
  });

  it("0 khi một trong hai mốc không đọc được", () => {
    expect(isoDaysBetween("hôm nay", "2026-11-30")).toBe(0);
    expect(isoDaysBetween("2026-11-30", "")).toBe(0);
  });
});

describe("đầu vào không hợp lệ không bao giờ ném", () => {
  const junk = ["", "   ", "hôm nay", "2026-1-1", "2026-11-30T10:00:00Z", "null"];

  it("calendarWindow trả cửa sổ một ngày thay vì ném", () => {
    for (const anchor of junk) {
      const window = calendarWindow("week", anchor);
      expect(window).toEqual({ view: "week", anchor, from: anchor, to: anchor });
      expect(calendarWindow("month", anchor).to).toBe(anchor);
    }
  });

  it("shiftCalendarWindow giữ cửa sổ suy biến, không ném", () => {
    const window = calendarWindow("month", "hôm nay");
    expect(shiftCalendarWindow(window, 1)).toEqual(window);
    expect(shiftCalendarWindow(window, -1)).toEqual(window);
  });
});

/**
 * Các hàm trên tính bằng `Date.UTC` nên không đọc đồng hồ địa phương. Kiểm bằng cách đổi
 * `process.env.TZ` giữa phiên (Node 24 nhận ngay, có `expect` khẳng định việc đổi có tác dụng
 * — nếu một runtime nào đó cache ICU thì test này đỏ chứ không âm thầm xanh vô nghĩa) rồi chạy
 * lại cùng một bộ dữ liệu: UTC, UTC+14 (Pacific/Kiritimati) và hai múi giờ nhảy DST đúng
 * 00:00 (Asia/Beirut 31/03/2024, America/Santiago 08/09/2024; thêm ngày Beirut lùi giờ 26/10/2024) — chính các ca mà số học ngày đi qua giờ
 * địa phương (`addDays` của `shared/utils/dates.ts`) phải tự xử lý.
 */
describe("không phụ thuộc TZ của máy chạy test", () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
  });

  // Ngày nhảy giờ đem đi dò, kèm ngày trước / sau viết tay (không tính bằng chính hàm đang test).
  const DST_DAYS = [
    { zone: "Asia/Beirut", prev: "2024-03-30", day: "2024-03-31", next: "2024-04-01", hours: 23, startsAt: 1 },
    { zone: "America/Santiago", prev: "2024-09-07", day: "2024-09-08", next: "2024-09-09", hours: 23, startsAt: 1 },
    { zone: "Asia/Beirut", prev: "2024-10-25", day: "2024-10-26", next: "2024-10-27", hours: 25, startsAt: 0 },
  ] as const;
  const dstProbes = DST_DAYS.flatMap(({ prev, day, next }) => [
    [prev, 1, day] as const,
    [day, 1, next] as const,
  ]);

  // Giữ độ phủ: ngày dò không còn là ngày nhảy giờ thì ca này đỏ, không âm thầm xanh.
  it.each(DST_DAYS)("$zone: $day dài $hours giờ", ({ zone, day, next, hours, startsAt }) => {
    process.env.TZ = zone;
    const midnight = (date: string) => {
      const [year, month, dayOfMonth] = date.split("-").map(Number);
      return new Date(year, month - 1, dayOfMonth).getTime();
    };
    // Nhảy tới đúng 00:00: nửa đêm không tồn tại, ngày bắt đầu lúc 01:00.
    expect(new Date(midnight(day)).getHours()).toBe(startsAt);
    expect((midnight(next) - midnight(day)) / 3_600_000).toBe(hours);
  });

  for (const timeZone of ["UTC", "Pacific/Kiritimati", "Asia/Beirut", "America/Santiago"]) {
    it(`cho cùng kết quả với TZ=${timeZone}`, () => {
      process.env.TZ = timeZone;
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);

      expect(WEEK_FROM_MONDAY.map(isoWeekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      for (const date of WEEK_FROM_MONDAY) {
        expect(startOfWeek(date)).toBe(MONDAY);
      }
      for (const [date, days, expected] of dstProbes) {
        expect(addIsoDays(date, days)).toBe(expected);
        expect(isoDaysBetween(date, expected)).toBe(days);
      }
      expect(calendarWindow("month", "2026-03-15")).toEqual({
        view: "month",
        anchor: "2026-03-15",
        from: "2026-02-23",
        to: "2026-04-05",
      });
      expect(shiftCalendarWindow(calendarWindow("month", "2026-01-31"), 1).anchor).toBe("2026-02-28");
    });
  }
});

describe("cách xem theo ngày (T087)", () => {
  it("cửa sổ ngày là đúng một ngày: from = to = anchor, kể cả ngày tràn được chuẩn hoá", () => {
    expect(calendarWindow("day", "2026-11-10")).toEqual({ view: "day", anchor: "2026-11-10", from: "2026-11-10", to: "2026-11-10" });
    expect(calendarWindow("day", "2026-02-30")).toMatchObject({ anchor: "2026-03-02", from: "2026-03-02", to: "2026-03-02" });
  });

  it("neo không đọc được → cửa sổ một ngày như các cách xem khác", () => {
    expect(calendarWindow("day", "hôm nay")).toMatchObject({ from: "hôm nay", to: "hôm nay" });
  });

  it("Trước / Sau dịch đúng một ngày, qua ranh giới tháng và năm", () => {
    const day = calendarWindow("day", "2026-12-31");
    expect(shiftCalendarWindow(day, 1).anchor).toBe("2027-01-01");
    expect(shiftCalendarWindow(day, -1).anchor).toBe("2026-12-30");
    expect(shiftCalendarWindow(calendarWindow("day", "2026-03-01"), -1)).toMatchObject({ anchor: "2026-02-28", view: "day" });
  });
});

