import { describe, expect, it } from "vitest";
import {
  ALL_DAY_LABEL,
  CALENDAR_EVENT_FIELDS,
  CALENDAR_NOT_CONNECTED_CODE,
  DEFAULT_EVENT_COLOR,
  EVENT_COLOR_BY_ID,
  RANGE_EVENTS_LIMIT,
  RANGE_EVENTS_MAX_PAGES,
  RANGE_EVENTS_PAGE_SIZE,
  TODAY_EVENTS_LIMIT,
  UNTITLED_EVENT_TITLE,
  eventOnDay,
  eventTimeLabel,
  isEventColor,
  safeCalendarLink,
  toRangeCalendarEvents,
  toTodayCalendarEvents,
} from "./calendar-events";

/** Múi giờ truyền tường minh ở mọi test, không dựa vào `process.env.TZ`. */
const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

/**
 * 2026-03-10T02:00:00Z = 09:00 ở Việt Nam (UTC+7). Ca có kỳ vọng giờ New York tự ghi đè `start` / `end`
 * sang mốc 2024 đã qua, để không phụ thuộc luật DST mà tzdata còn có thể đổi.
 */
function timed(overrides: Record<string, unknown> = {}) {
  return {
    id: "ev-1",
    summary: "Họp kế hoạch tuần",
    location: "Viewix Factory",
    start: { dateTime: "2026-03-10T02:00:00Z" },
    end: { dateTime: "2026-03-10T03:30:00Z" },
    ...overrides,
  };
}

function allDay(overrides: Record<string, unknown> = {}) {
  return {
    id: "ev-all",
    summary: "Nghỉ lễ",
    start: { date: "2026-03-10" },
    end: { date: "2026-03-11" },
    ...overrides,
  };
}

describe("hằng số dùng chung", () => {
  it("giữ đúng mã lỗi, hạn số sự kiện và nhãn", () => {
    expect(CALENDAR_NOT_CONNECTED_CODE).toBe("calendar_not_connected");
    expect(TODAY_EVENTS_LIMIT).toBe(20);
    expect(ALL_DAY_LABEL).toBe("Cả ngày");
    expect(DEFAULT_EVENT_COLOR).toBe("#7960CE");
  });

  it("có đủ 11 màu sự kiện chuẩn của Google, toàn hex", () => {
    expect(Object.keys(EVENT_COLOR_BY_ID)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]);
    for (const color of Object.values(EVENT_COLOR_BY_ID)) expect(color).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("CALENDAR_EVENT_FIELDS", () => {
  it("xin đúng các trường thẻ cần, không hơn", () => {
    expect(CALENDAR_EVENT_FIELDS).toBe(
      "nextPageToken,timeZone,items(id,summary,location,status,colorId,htmlLink,start(dateTime,date),end(dateTime,date))",
    );
  });

  it("xin nextPageToken ở cấp ngoài (thiếu nó thì phân trang dừng ở trang đầu)", () => {
    const outer = CALENDAR_EVENT_FIELDS.slice(0, CALENDAR_EVENT_FIELDS.indexOf("items("));
    expect(outer.split(",")).toContain("nextPageToken");
  });
});

describe("toTodayCalendarEvents · sự kiện có giờ", () => {
  it("đổi mốc ISO thành HH:mm theo múi giờ truyền vào", () => {
    expect(toTodayCalendarEvents([timed()], { timeZone: VN })).toEqual([
      {
        id: "ev-1",
        start: "09:00",
        end: "10:30",
        title: "Họp kế hoạch tuần",
        subtitle: "Viewix Factory",
        color: DEFAULT_EVENT_COLOR,
      },
    ]);
  });

  it("cùng dữ liệu ở hai múi giờ cho hai giờ khác nhau", () => {
    // 2024-03-12: New York đã sang giờ mùa hè (EDT, UTC-4) → 22:00 ngày 11/03.
    const raw = timed({ start: { dateTime: "2024-03-12T02:00:00Z" }, end: { dateTime: "2024-03-12T03:30:00Z" } });
    const [vn] = toTodayCalendarEvents([raw], { timeZone: VN });
    const [ny] = toTodayCalendarEvents([raw], { timeZone: NY });
    expect([vn.start, vn.end]).toEqual(["09:00", "10:30"]);
    expect([ny.start, ny.end]).toEqual(["22:00", "23:30"]);
  });

  it("`end` thiếu → chuỗi rỗng", () => {
    expect(toTodayCalendarEvents([timed({ end: undefined })], { timeZone: VN })[0].end).toBe("");
    expect(toTodayCalendarEvents([timed({ end: { dateTime: null } })], { timeZone: VN })[0].end).toBe("");
    expect(toTodayCalendarEvents([timed({ end: null })], { timeZone: VN })[0].end).toBe("");
  });

  it("không đánh dấu allDay", () => {
    expect(toTodayCalendarEvents([timed()], { timeZone: VN })[0].allDay).toBeUndefined();
  });
});

describe("toTodayCalendarEvents · sự kiện cả ngày", () => {
  it("hiện nhãn Cả ngày, không có giờ kết thúc, allDay = true", () => {
    expect(toTodayCalendarEvents([allDay()], { timeZone: VN })).toEqual([
      { id: "ev-all", start: ALL_DAY_LABEL, end: "", title: "Nghỉ lễ", subtitle: "", color: DEFAULT_EVENT_COLOR, allDay: true },
    ]);
  });

  it("bỏ qua `end.date` dù Google có trả", () => {
    const [event] = toTodayCalendarEvents([allDay({ end: { date: "2026-03-11" } })], { timeZone: NY });
    expect(event.end).toBe("");
  });

  it("`dateTime` thắng `date` khi có cả hai", () => {
    const raw = timed({ start: { dateTime: "2026-03-10T02:00:00Z", date: "2026-03-10" } });
    const [event] = toTodayCalendarEvents([raw], { timeZone: VN });
    expect(event.start).toBe("09:00");
    expect(event.allDay).toBeUndefined();
  });
});

describe("toTodayCalendarEvents · bỏ sự kiện không dùng được", () => {
  it("bỏ sự kiện đã huỷ", () => {
    expect(toTodayCalendarEvents([timed({ status: "cancelled" })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ status: "confirmed" })], { timeZone: VN })).toHaveLength(1);
  });

  it("bỏ sự kiện thiếu id", () => {
    expect(toTodayCalendarEvents([timed({ id: undefined })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ id: null })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ id: "  " })], { timeZone: VN })).toEqual([]);
  });

  it("bỏ sự kiện thiếu cả dateTime và date", () => {
    expect(toTodayCalendarEvents([timed({ start: undefined })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ start: null })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ start: {} })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ start: { dateTime: null, date: null } })], { timeZone: VN })).toEqual([]);
  });

  it("mảng rỗng → mảng rỗng", () => {
    expect(toTodayCalendarEvents([], { timeZone: VN })).toEqual([]);
  });

  it("input rác không ném", () => {
    const raw = [null, undefined, 7, "x", {}, { id: 1 }, [], true];
    expect(toTodayCalendarEvents(raw, { timeZone: VN })).toEqual([]);
  });

  it("múi giờ lạ không ném: giữ sự kiện cả ngày, bỏ sự kiện có giờ", () => {
    const events = toTodayCalendarEvents([timed(), allDay()], { timeZone: "Mars/Olympus" });
    expect(events.map((event) => event.id)).toEqual(["ev-all"]);
    expect(events[0].start).toBe(ALL_DAY_LABEL);
  });

  it("bỏ sự kiện có giờ mà ISO không đọc được (không in được giờ nào)", () => {
    expect(toTodayCalendarEvents([timed({ start: { dateTime: "khong-phai-ngay" } })], { timeZone: VN })).toEqual([]);
    expect(toTodayCalendarEvents([timed({ start: { dateTime: "   " } })], { timeZone: VN })).toEqual([]);
  });

  it("sự kiện cả ngày có `date` rác vẫn giữ (nhãn Cả ngày là đủ để vẽ)", () => {
    const [event] = toTodayCalendarEvents([allDay({ start: { date: "khong-phai-ngay" } })], { timeZone: VN });
    expect(event).toMatchObject({ id: "ev-all", start: ALL_DAY_LABEL, allDay: true });
  });

  it("`end` không đọc được chỉ mất giờ kết thúc, không bỏ sự kiện", () => {
    const [event] = toTodayCalendarEvents([timed({ end: { dateTime: "khong-phai-ngay" } })], { timeZone: VN });
    expect(event).toMatchObject({ id: "ev-1", start: "09:00", end: "" });
    expect(event.allDay).toBeUndefined();
  });
});

describe("toTodayCalendarEvents · thứ tự", () => {
  it("xếp theo mốc bắt đầu dù input đảo ngược", () => {
    const raw = [
      timed({ id: "chiều", start: { dateTime: "2026-03-10T07:00:00Z" }, end: undefined }),
      timed({ id: "trưa", start: { dateTime: "2026-03-10T05:00:00Z" }, end: undefined }),
      timed({ id: "sáng", start: { dateTime: "2026-03-10T02:00:00Z" }, end: undefined }),
    ];
    expect(toTodayCalendarEvents(raw, { timeZone: VN }).map((event) => event.id)).toEqual(["sáng", "trưa", "chiều"]);
  });

  it("sự kiện cả ngày lên trước sự kiện có giờ", () => {
    const raw = [timed(), allDay(), timed({ id: "ev-2", start: { dateTime: "2026-03-10T00:30:00Z" } })];
    expect(toTodayCalendarEvents(raw, { timeZone: VN }).map((event) => event.id)).toEqual(["ev-all", "ev-2", "ev-1"]);
  });

  it("không sửa mảng input", () => {
    const raw = [timed({ id: "muộn", start: { dateTime: "2026-03-10T07:00:00Z" } }), timed({ id: "sớm" })];
    const snapshot = JSON.stringify(raw);
    toTodayCalendarEvents(raw, { timeZone: VN });
    expect(JSON.stringify(raw)).toBe(snapshot);
    expect(raw[0].id).toBe("muộn");
  });
});

describe("toTodayCalendarEvents · limit", () => {
  function many(count: number) {
    return Array.from({ length: count }, (_, index) => timed({ id: `ev-${index}` }));
  }

  it("cắt theo limit truyền vào, giữ các sự kiện sớm nhất", () => {
    const raw = [
      timed({ id: "ba", start: { dateTime: "2026-03-10T07:00:00Z" } }),
      timed({ id: "một", start: { dateTime: "2026-03-10T02:00:00Z" } }),
      timed({ id: "hai", start: { dateTime: "2026-03-10T05:00:00Z" } }),
    ];
    expect(toTodayCalendarEvents(raw, { timeZone: VN, limit: 2 }).map((event) => event.id)).toEqual(["một", "hai"]);
  });

  it("cắt theo TODAY_EVENTS_LIMIT khi không truyền limit", () => {
    expect(toTodayCalendarEvents(many(TODAY_EVENTS_LIMIT + 5), { timeZone: VN })).toHaveLength(TODAY_EVENTS_LIMIT);
  });

  it("limit 0 hoặc âm → mảng rỗng", () => {
    expect(toTodayCalendarEvents(many(3), { timeZone: VN, limit: 0 })).toEqual([]);
    expect(toTodayCalendarEvents(many(3), { timeZone: VN, limit: -2 })).toEqual([]);
  });

  it("limit không phải số nguyên (NaN, ∞, 2.5) → dùng TODAY_EVENTS_LIMIT", () => {
    for (const limit of [Number.NaN, Number.POSITIVE_INFINITY, 2.5]) {
      expect(toTodayCalendarEvents(many(3), { timeZone: VN, limit })).toHaveLength(3);
      expect(toTodayCalendarEvents(many(TODAY_EVENTS_LIMIT + 5), { timeZone: VN, limit })).toHaveLength(
        TODAY_EVENTS_LIMIT,
      );
    }
  });

  it("limit undefined → cũng dùng TODAY_EVENTS_LIMIT", () => {
    expect(toTodayCalendarEvents(many(3), { timeZone: VN, limit: undefined })).toHaveLength(3);
  });
});

describe("toTodayCalendarEvents · tiêu đề và địa điểm", () => {
  it("cắt khoảng trắng của summary", () => {
    expect(toTodayCalendarEvents([timed({ summary: "  Họp nhanh  " })], { timeZone: VN })[0].title).toBe("Họp nhanh");
  });

  it("summary rỗng / vắng / chỉ khoảng trắng → nhãn mặc định", () => {
    for (const summary of ["", "   ", undefined, null]) {
      expect(toTodayCalendarEvents([timed({ summary })], { timeZone: VN })[0].title).toBe(UNTITLED_EVENT_TITLE);
    }
  });

  it("location vắng → subtitle rỗng, có thì cắt khoảng trắng", () => {
    expect(toTodayCalendarEvents([timed({ location: undefined })], { timeZone: VN })[0].subtitle).toBe("");
    expect(toTodayCalendarEvents([timed({ location: null })], { timeZone: VN })[0].subtitle).toBe("");
    expect(toTodayCalendarEvents([timed({ location: "  Phòng 2  " })], { timeZone: VN })[0].subtitle).toBe("Phòng 2");
  });
});

describe("toTodayCalendarEvents · màu", () => {
  it("colorId biết → màu trong bảng", () => {
    expect(toTodayCalendarEvents([timed({ colorId: "5" })], { timeZone: VN })[0].color).toBe(EVENT_COLOR_BY_ID["5"]);
    expect(toTodayCalendarEvents([timed({ colorId: "11" })], { timeZone: VN })[0].color).toBe(EVENT_COLOR_BY_ID["11"]);
  });

  it("colorId lạ hoặc vắng → màu mặc định", () => {
    for (const colorId of ["99", "", "0", undefined, null, 5]) {
      expect(toTodayCalendarEvents([timed({ colorId })], { timeZone: VN })[0].color).toBe(DEFAULT_EVENT_COLOR);
    }
  });

  it("colorId trùng tên thuộc tính của Object.prototype → màu mặc định, vẫn là chuỗi", () => {
    for (const colorId of ["__proto__", "constructor", "toString", "valueOf", "hasOwnProperty"]) {
      const { color } = toTodayCalendarEvents([timed({ colorId })], { timeZone: VN })[0];
      expect(color).toBe(DEFAULT_EVENT_COLOR);
      expect(typeof color).toBe("string");
    }
  });

  it("mọi màu hàm trả ra đều qua được isEventColor", () => {
    const raw = ["1", "11", "__proto__", undefined].map((colorId, index) => timed({ id: `ev-${index}`, colorId }));
    const events = toTodayCalendarEvents(raw, { timeZone: VN });
    expect(events).toHaveLength(4);
    for (const event of events) expect(isEventColor(event.color)).toBe(true);
  });
});

describe("isEventColor", () => {
  it("nhận 11 màu trong bảng và màu mặc định", () => {
    expect(isEventColor(DEFAULT_EVENT_COLOR)).toBe(true);
    for (const color of Object.values(EVENT_COLOR_BY_ID)) expect(isEventColor(color)).toBe(true);
  });

  it("từ chối hex lạ, chuỗi tiêm CSS, kiểu không phải chuỗi", () => {
    for (const value of ["#123456", "red; background: url(x)", "", "  #7960CE  ", null, undefined, 7, {}]) {
      expect(isEventColor(value)).toBe(false);
    }
  });

  it("từ chối tên thuộc tính của Object.prototype", () => {
    for (const value of ["__proto__", "constructor", "toString"]) expect(isEventColor(value)).toBe(false);
  });
});

// --- T021 · toRangeCalendarEvents: thêm khoảng ngày (`date` → `endDate`, inclusive) ---

describe("toRangeCalendarEvents · sự kiện cả ngày", () => {
  it("một ngày: `end.date` exclusive của Google quy về inclusive", () => {
    expect(toRangeCalendarEvents([allDay()], { timeZone: VN })).toEqual([
      {
        id: "ev-all",
        start: ALL_DAY_LABEL,
        end: "",
        title: "Nghỉ lễ",
        subtitle: "",
        color: DEFAULT_EVENT_COLOR,
        allDay: true,
        date: "2026-03-10",
        endDate: "2026-03-10",
      },
    ]);
  });

  it("ba ngày: 10/03 → 13/03 exclusive thành 10/03 → 12/03 inclusive", () => {
    const [event] = toRangeCalendarEvents([allDay({ end: { date: "2026-03-13" } })], { timeZone: VN });
    expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-12"]);
  });

  it("qua biên tháng: 28/02 → 02/03 exclusive thành 28/02 → 01/03", () => {
    const raw = allDay({ start: { date: "2026-02-28" }, end: { date: "2026-03-02" } });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate]).toEqual(["2026-02-28", "2026-03-01"]);
  });

  it("thiếu `end` → endDate bằng date", () => {
    for (const end of [undefined, null, {}, { date: null }, { date: "   " }, { dateTime: "2026-03-11T00:00:00Z" }]) {
      const [event] = toRangeCalendarEvents([allDay({ end })], { timeZone: VN });
      expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-10"]);
    }
  });

  it("`end.date` không đọc được → endDate bằng date", () => {
    const [event] = toRangeCalendarEvents([allDay({ end: { date: "khong-phai-ngay" } })], { timeZone: VN });
    expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-10"]);
  });

  it("`end.date` bằng hoặc trước `start.date` → endDate bằng date, không bao giờ lùi", () => {
    for (const date of ["2026-03-10", "2026-03-09", "2026-01-01"]) {
      const [event] = toRangeCalendarEvents([allDay({ end: { date } })], { timeZone: VN });
      expect(event.endDate).toBe("2026-03-10");
    }
  });

  it("khoảng ngày không phụ thuộc múi giờ (cả ngày là ngày lịch)", () => {
    const raw = allDay({ end: { date: "2026-03-13" } });
    const vn = toRangeCalendarEvents([raw], { timeZone: VN })[0];
    const ny = toRangeCalendarEvents([raw], { timeZone: NY })[0];
    expect([vn.date, vn.endDate]).toEqual([ny.date, ny.endDate]);
  });

  it("múi giờ lạ vẫn giữ sự kiện cả ngày", () => {
    const [event] = toRangeCalendarEvents([allDay()], { timeZone: "Mars/Olympus" });
    expect(event).toMatchObject({ id: "ev-all", date: "2026-03-10", endDate: "2026-03-10", allDay: true });
  });
});

describe("toRangeCalendarEvents · sự kiện có giờ", () => {
  it("trong ngày: date bằng endDate, giữ nguyên các trường của CalendarEvent", () => {
    expect(toRangeCalendarEvents([timed()], { timeZone: VN })).toEqual([
      {
        id: "ev-1",
        start: "09:00",
        end: "10:30",
        title: "Họp kế hoạch tuần",
        subtitle: "Viewix Factory",
        color: DEFAULT_EVENT_COLOR,
        date: "2026-03-10",
        endDate: "2026-03-10",
      },
    ]);
  });

  it("phần CalendarEvent trùng khít toTodayCalendarEvents", () => {
    const raw = [timed({ colorId: "5" }), allDay()];
    const today = toTodayCalendarEvents(raw, { timeZone: VN });
    const range = toRangeCalendarEvents(raw, { timeZone: VN }).map(({ date, endDate, ...event }) => {
      expect(typeof date).toBe("string");
      expect(typeof endDate).toBe("string");
      return event;
    });
    expect(range).toEqual(today);
  });

  it("qua nửa đêm: endDate là ngày hôm sau", () => {
    const raw = timed({ start: { dateTime: "2026-03-10T16:00:00Z" }, end: { dateTime: "2026-03-10T18:00:00Z" } });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate, event.start, event.end]).toEqual([
      "2026-03-10",
      "2026-03-11",
      "23:00",
      "01:00",
    ]);
  });

  it("kết thúc đúng 00:00 địa phương → endDate không sang ngày hôm sau", () => {
    const raw = timed({ start: { dateTime: "2026-03-10T15:00:00Z" }, end: { dateTime: "2026-03-10T17:00:00Z" } });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate, event.start, event.end]).toEqual([
      "2026-03-10",
      "2026-03-10",
      "22:00",
      "00:00",
    ]);
  });

  it("bắt đầu đúng 00:00 và kết thúc 00:00 hôm sau → vẫn đúng một ngày", () => {
    const raw = timed({ start: { dateTime: "2026-03-09T17:00:00Z" }, end: { dateTime: "2026-03-10T17:00:00Z" } });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-10"]);
  });

  it("kết thúc một giây sau nửa đêm → vẫn phủ ngày hôm sau (nhãn giờ không có giây)", () => {
    const raw = timed({
      start: { dateTime: "2026-03-10T15:00:00Z" },
      end: { dateTime: "2026-03-10T17:00:30Z" },
    });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate, event.end]).toEqual(["2026-03-10", "2026-03-11", "00:00"]);
  });

  it("kết thúc ngay trước và ngay sau nửa đêm → đúng một ngày / hai ngày", () => {
    const before = timed({
      start: { dateTime: "2026-03-10T15:00:00Z" },
      end: { dateTime: "2026-03-10T16:59:00Z" },
    });
    const [early] = toRangeCalendarEvents([before], { timeZone: VN });
    expect([early.date, early.endDate, early.end]).toEqual(["2026-03-10", "2026-03-10", "23:59"]);

    const after = timed({
      start: { dateTime: "2026-03-10T15:00:00Z" },
      end: { dateTime: "2026-03-10T17:01:00Z" },
    });
    const [late] = toRangeCalendarEvents([after], { timeZone: VN });
    expect([late.date, late.endDate, late.end]).toEqual(["2026-03-10", "2026-03-11", "00:01"]);
  });

  // R1: phép lùi một ngày phải so **mốc thật** với mốc bắt đầu ngày ở múi giờ đó, không so
  // nhãn "HH:mm" — ở ngày chuyển DST nhãn và mốc không còn tương ứng một-một.
  it("zone nhảy giờ đúng 00:00: kết thúc đúng lúc ngày mới bắt đầu thì không phủ ngày mới", () => {
    // Asia/Beirut 30/03/2025 bắt đầu lúc 01:00 (00:00 không tồn tại) = 2025-03-29T22:00:00Z.
    const raw = timed({
      start: { dateTime: "2025-03-29T20:00:00Z" },
      end: { dateTime: "2025-03-29T22:00:00Z" },
    });
    const [event] = toRangeCalendarEvents([raw], { timeZone: "Asia/Beirut" });
    expect([event.date, event.endDate, event.start, event.end]).toEqual([
      "2025-03-29",
      "2025-03-29",
      "22:00",
      "01:00",
    ]);
  });

  it("zone có nửa đêm lặp hai lần: lần 00:00 thứ hai vẫn thuộc ngày mới", () => {
    // America/Havana 02/11/2025: ngày bắt đầu ở 04:00Z (00:00 lần đầu); mốc 05:00Z là 00:00
    // lần hai, tức sự kiện đã phủ 00:00–01:00 của ngày 02/11 nên ô 02/11 phải có nó.
    const raw = timed({
      start: { dateTime: "2025-11-02T03:00:00Z" },
      end: { dateTime: "2025-11-02T05:00:00Z" },
    });
    const [event] = toRangeCalendarEvents([raw], { timeZone: "America/Havana" });
    expect([event.date, event.endDate, event.start, event.end]).toEqual([
      "2025-11-01",
      "2025-11-02",
      "23:00",
      "00:00",
    ]);
  });

  it("zone không có DST: kết thúc đúng mốc nửa đêm vẫn lùi một ngày", () => {
    const raw = timed({
      start: { dateTime: "2025-11-01T14:00:00Z" },
      end: { dateTime: "2025-11-01T17:00:00Z" },
    });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate, event.start, event.end]).toEqual([
      "2025-11-01",
      "2025-11-01",
      "21:00",
      "00:00",
    ]);
  });

  it("kết thúc trước mốc bắt đầu → endDate bằng date, không bao giờ lùi", () => {
    const raw = timed({ start: { dateTime: "2026-03-10T02:00:00Z" }, end: { dateTime: "2026-03-01T02:00:00Z" } });
    const [event] = toRangeCalendarEvents([raw], { timeZone: VN });
    expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-10"]);
  });

  it("thiếu / không đọc được `end.dateTime` → endDate bằng date", () => {
    for (const end of [undefined, null, {}, { dateTime: null }, { dateTime: "khong-phai-ngay" }]) {
      const [event] = toRangeCalendarEvents([timed({ end })], { timeZone: VN });
      expect([event.date, event.endDate]).toEqual(["2026-03-10", "2026-03-10"]);
    }
  });

  it("cùng một mốc UTC cho hai ngày khác nhau ở hai múi giờ", () => {
    const raw = timed({ start: { dateTime: "2024-03-12T17:30:00Z" }, end: { dateTime: "2024-03-12T18:30:00Z" } });
    const [vn] = toRangeCalendarEvents([raw], { timeZone: VN });
    const [ny] = toRangeCalendarEvents([raw], { timeZone: NY });
    expect([vn.date, vn.start]).toEqual(["2024-03-13", "00:30"]);
    expect([ny.date, ny.start]).toEqual(["2024-03-12", "13:30"]);
  });
});

describe("toRangeCalendarEvents · bỏ sự kiện không dùng được", () => {
  it("bỏ sự kiện đã huỷ, thiếu id, hoặc thiếu mốc bắt đầu", () => {
    expect(toRangeCalendarEvents([timed({ status: "cancelled" })], { timeZone: VN })).toEqual([]);
    expect(toRangeCalendarEvents([allDay({ status: "cancelled" })], { timeZone: VN })).toEqual([]);
    expect(toRangeCalendarEvents([timed({ id: "  " })], { timeZone: VN })).toEqual([]);
    expect(toRangeCalendarEvents([timed({ start: {} })], { timeZone: VN })).toEqual([]);
    expect(toRangeCalendarEvents([timed({ start: null })], { timeZone: VN })).toEqual([]);
  });

  it("bỏ sự kiện có giờ mà `start.dateTime` không đọc được", () => {
    expect(toRangeCalendarEvents([timed({ start: { dateTime: "khong-phai-ngay" } })], { timeZone: VN })).toEqual([]);
    expect(toRangeCalendarEvents([timed()], { timeZone: "Mars/Olympus" })).toEqual([]);
  });

  it("bỏ sự kiện cả ngày mà `start.date` không ra được ngày lịch", () => {
    for (const date of ["khong-phai-ngay", "2026-3-1", "10/03/2026", "2026-03-10T00:00:00Z"]) {
      expect(toRangeCalendarEvents([allDay({ start: { date } })], { timeZone: VN })).toEqual([]);
    }
  });

  it("mảng rỗng và input rác không ném", () => {
    expect(toRangeCalendarEvents([], { timeZone: VN })).toEqual([]);
    const raw = [null, undefined, 7, "x", {}, { id: 1 }, [], [[1]], true, { start: { date: 5 } }];
    expect(toRangeCalendarEvents(raw, { timeZone: VN })).toEqual([]);
  });

  it("không sửa mảng input", () => {
    const raw = [timed({ id: "muộn", start: { dateTime: "2026-03-10T07:00:00Z" } }), allDay()];
    const snapshot = JSON.stringify(raw);
    toRangeCalendarEvents(raw, { timeZone: VN });
    expect(JSON.stringify(raw)).toBe(snapshot);
    expect(raw[0].id).toBe("muộn");
  });

  it("endDate không bao giờ trước date ở mọi ca", () => {
    const raw = [
      allDay({ id: "a", end: { date: "2026-01-01" } }),
      allDay({ id: "b", end: undefined }),
      timed({ id: "c", end: { dateTime: "2026-03-10T17:00:00Z" } }),
      timed({ id: "d", end: { dateTime: "2026-02-01T00:00:00Z" } }),
    ];
    const events = toRangeCalendarEvents(raw, { timeZone: VN });
    expect(events).toHaveLength(4);
    for (const event of events) expect(event.endDate >= event.date).toBe(true);
  });
});

describe("toRangeCalendarEvents · thứ tự và limit", () => {
  function many(count: number) {
    return Array.from({ length: count }, (_, index) => timed({ id: `ev-${index}` }));
  }

  it("RANGE_EVENTS_PAGE_SIZE là 250, RANGE_EVENTS_MAX_PAGES là 8", () => {
    expect(RANGE_EVENTS_PAGE_SIZE).toBe(250);
    expect(RANGE_EVENTS_MAX_PAGES).toBe(8);
  });

  it("RANGE_EVENTS_LIMIT = cỡ trang × số trang tối đa = 2000", () => {
    expect(RANGE_EVENTS_LIMIT).toBe(RANGE_EVENTS_PAGE_SIZE * RANGE_EVENTS_MAX_PAGES);
    expect(RANGE_EVENTS_LIMIT).toBe(2000);
  });

  it("cả ngày lên trước, rồi theo mốc bắt đầu tăng dần", () => {
    const raw = [
      timed({ id: "chiều", start: { dateTime: "2026-03-10T07:00:00Z" } }),
      allDay({ id: "cả-ngày" }),
      timed({ id: "sáng", start: { dateTime: "2026-03-10T02:00:00Z" } }),
      allDay({ id: "cả-ngày-sớm", start: { date: "2026-03-09" }, end: { date: "2026-03-12" } }),
    ];
    expect(toRangeCalendarEvents(raw, { timeZone: VN }).map((event) => event.id)).toEqual([
      "cả-ngày-sớm",
      "cả-ngày",
      "sáng",
      "chiều",
    ]);
  });

  it("limit truyền vào cắt danh sách, giữ các sự kiện sớm nhất", () => {
    const raw = [
      timed({ id: "ba", start: { dateTime: "2026-03-10T07:00:00Z" } }),
      timed({ id: "một", start: { dateTime: "2026-03-10T02:00:00Z" } }),
      timed({ id: "hai", start: { dateTime: "2026-03-10T05:00:00Z" } }),
    ];
    expect(toRangeCalendarEvents(raw, { timeZone: VN, limit: 2 }).map((event) => event.id)).toEqual(["một", "hai"]);
  });

  it("limit 0 hoặc âm → mảng rỗng", () => {
    expect(toRangeCalendarEvents(many(3), { timeZone: VN, limit: 0 })).toEqual([]);
    expect(toRangeCalendarEvents(many(3), { timeZone: VN, limit: -5 })).toEqual([]);
  });

  it("limit vắng hoặc không phải số nguyên → RANGE_EVENTS_LIMIT", () => {
    for (const limit of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 2.5]) {
      expect(toRangeCalendarEvents(many(3), { timeZone: VN, limit })).toHaveLength(3);
      expect(toRangeCalendarEvents(many(RANGE_EVENTS_LIMIT + 3), { timeZone: VN, limit })).toHaveLength(
        RANGE_EVENTS_LIMIT,
      );
    }
    expect(toRangeCalendarEvents(many(RANGE_EVENTS_LIMIT + 3), { timeZone: VN })).toHaveLength(RANGE_EVENTS_LIMIT);
  });
});

/** Sự kiện có giờ 22:00 ngày 10/03 → 09:00 ngày 12/03 (giờ Việt Nam). */
const LONG_TIMED = {
  id: "long",
  summary: "Triển khai",
  start: { dateTime: "2026-03-10T15:00:00Z" },
  end: { dateTime: "2026-03-12T02:00:00Z" },
};

function rangeOf(raw: unknown) {
  return toRangeCalendarEvents([raw], { timeZone: VN })[0];
}

describe("eventOnDay + eventTimeLabel", () => {
  const event = rangeOf(LONG_TIMED);
  const labelOn = (day: string) => eventTimeLabel(eventOnDay(event, day));

  it("ngày đầu giờ bắt đầu, ngày giữa Cả ngày, ngày cuối đến HH:mm", () => {
    expect([labelOn("2026-03-10"), labelOn("2026-03-11"), labelOn("2026-03-12")]).toEqual([
      "22:00",
      "Cả ngày",
      "đến 09:00",
    ]);
    expect(eventOnDay(event, "2026-03-11").allDay).toBe(true);
    expect(eventOnDay(event, "2026-03-12").endsToday).toBe(true);
  });

  it("không mutate sự kiện dùng chung", () => {
    const frozen = Object.freeze({ ...event });
    expect(eventOnDay(frozen, "2026-03-11")).not.toBe(frozen);
    expect(eventOnDay(frozen, "2026-03-12")).not.toBe(frozen);
    expect(frozen).toEqual(event);
  });

  it("dài đúng 2 ngày: không có ngày giữa", () => {
    const two = rangeOf({ ...LONG_TIMED, end: { dateTime: "2026-03-11T02:00:00Z" } });
    expect(["2026-03-10", "2026-03-11"].map((day) => eventTimeLabel(eventOnDay(two, day)))).toEqual([
      "22:00",
      "đến 09:00",
    ]);
  });

  it("kết thúc đúng 00:00: ngày cuối thực phủ trọn nên là Cả ngày", () => {
    // 22:00 ngày 10 → 00:00 ngày 12: ngày cuối là 11.
    const midnight = rangeOf({ ...LONG_TIMED, end: { dateTime: "2026-03-11T17:00:00Z" } });
    expect(midnight.endDate).toBe("2026-03-11");
    expect(eventTimeLabel(eventOnDay(midnight, "2026-03-11"))).toBe("Cả ngày");
  });

  it("22:00 → 00:00 vẫn là sự kiện một ngày", () => {
    const single = rangeOf({ ...LONG_TIMED, end: { dateTime: "2026-03-10T17:00:00Z" } });
    expect(eventOnDay(single, "2026-03-10")).toBe(single);
    expect(eventTimeLabel(single)).toBe("22:00");
  });

  it("sự kiện một ngày và cả ngày giữ nguyên", () => {
    const single = rangeOf(timed());
    const days = rangeOf(allDay({ end: { date: "2026-03-13" } }));
    expect(eventOnDay(single, "2026-03-10")).toBe(single);
    expect(eventOnDay(days, "2026-03-12")).toBe(days);
  });

  it("sự kiện cả ngày thiếu nhãn vẫn đọc là Cả ngày", () => {
    expect(eventTimeLabel({ ...rangeOf(allDay()), start: "" })).toBe(ALL_DAY_LABEL);
  });
});

describe("toTodayCalendarEvents · sự kiện kéo nhiều ngày", () => {
  const raw = [
    timed({ id: "sáng", start: { dateTime: "2026-03-11T01:00:00Z" }, end: { dateTime: "2026-03-11T02:00:00Z" } }),
    { ...LONG_TIMED, id: "cuối", end: { dateTime: "2026-03-11T02:00:00Z" } },
    { ...LONG_TIMED, id: "giữa" },
  ];

  it("theo ngày đang xem: Cả ngày, rồi đến HH:mm, rồi sự kiện có giờ", () => {
    const events = toTodayCalendarEvents(raw, { timeZone: VN, day: "2026-03-11" });
    expect(events.map((event) => [event.id, eventTimeLabel(event)])).toEqual([
      ["giữa", "Cả ngày"],
      ["cuối", "đến 09:00"],
      ["sáng", "08:00"],
    ]);
  });

  it("không mang khoảng ngày ra ngoài và ngày đầu vẫn hiện giờ bắt đầu", () => {
    const [event] = toTodayCalendarEvents([LONG_TIMED], { timeZone: VN, day: "2026-03-10" });
    expect(event).toEqual({
      id: "long",
      title: "Triển khai",
      subtitle: "",
      color: DEFAULT_EVENT_COLOR,
      start: "22:00",
      end: "",
    });
  });

  it("ngày đầu bỏ giờ kết thúc (kể cả 00:00 → 00:00), sự kiện một ngày giữ hai giờ", () => {
    const fromMidnight = { ...LONG_TIMED, id: "nửa đêm", start: { dateTime: "2026-03-09T17:00:00Z" } };
    const events = toTodayCalendarEvents([fromMidnight, timed()], { timeZone: VN, day: "2026-03-10" });
    expect(events.map((event) => [event.start, event.end])).toEqual([
      ["00:00", ""],
      ["09:00", "10:30"],
    ]);
  });

  it("nhóm đến HH:mm xếp theo giờ kết thúc rồi tiêu đề", () => {
    const ending = (id: string, summary: string, endAt: string, startAt = "2026-03-09T15:00:00Z") => ({
      id,
      summary,
      start: { dateTime: startAt },
      end: { dateTime: endAt },
    });
    const events = toTodayCalendarEvents(
      [
        ending("muộn", "A", "2026-03-11T05:00:00Z"),
        ending("sớm-b", "B", "2026-03-11T02:00:00Z"),
        ending("sớm-a", "A", "2026-03-11T02:00:00Z", "2026-03-10T15:00:00Z"),
      ],
      { timeZone: VN, day: "2026-03-11" },
    );
    expect(events.map((event) => event.id)).toEqual(["sớm-a", "sớm-b", "muộn"]);
  });

  it("nhóm Cả ngày (gồm ngày giữa) xếp theo tiêu đề", () => {
    const events = toTodayCalendarEvents(
      [
        allDay({ id: "nghỉ", summary: "C", start: { date: "2026-03-09" }, end: { date: "2026-03-12" } }),
        { ...LONG_TIMED, id: "giữa-b", summary: "B" },
        allDay({ id: "lễ", summary: "A", start: { date: "2026-03-11" }, end: { date: "2026-03-12" } }),
      ],
      { timeZone: VN, day: "2026-03-11" },
    );
    expect(events.map((event) => event.id)).toEqual(["lễ", "giữa-b", "nghỉ"]);
  });
});

describe("htmlLink của sự kiện (T087)", () => {
  const GOOD = "https://www.google.com/calendar/event?eid=abc123";

  it.each([
    [GOOD, GOOD],
    ["  https://www.google.com/calendar/event?eid=abc123  ", GOOD],
    ["https://calendar.google.com/calendar/u/0/r/eventedit/abc", "https://calendar.google.com/calendar/u/0/r/eventedit/abc"],
    ["https://www.google.com/calendar", "https://www.google.com/calendar"],
  ])("nhận %j", (value, expected) => {
    expect(safeCalendarLink(value)).toBe(expected);
  });

  it.each([
    ["javascript:alert(1)"],
    ["http://www.google.com/calendar/event?eid=1"],
    ["https://evil.example.com/calendar/event"],
    ["https://www.google.com.evil.example/calendar/event"],
    ["https://www.google.com/search?q=calendar"],
    ["https://www.google.com/calendarx/event"],
    ["https://user:pw@www.google.com/calendar/event"],
    ["https://www.google.com:8443/calendar/event"],
    ["//www.google.com/calendar/event"],
    ["data:text/html,<script>"],
    [""],
    ["   "],
    [null],
    [undefined],
    [42],
    [{ href: GOOD }],
  ])("từ chối %j", (value) => {
    expect(safeCalendarLink(value)).toBeNull();
  });

  it("sự kiện có htmlLink hợp lệ mang theo link đã chuẩn hoá; link xấu hoặc vắng thì không có trường htmlLink", () => {
    const withLink = toTodayCalendarEvents([timed({ htmlLink: GOOD })], { timeZone: VN });
    expect(withLink[0]?.htmlLink).toBe(GOOD);
    const bad = toTodayCalendarEvents([timed({ htmlLink: "javascript:alert(1)" })], { timeZone: VN });
    expect(bad[0]).not.toHaveProperty("htmlLink");
    const absent = toTodayCalendarEvents([timed()], { timeZone: VN });
    expect(absent[0]).not.toHaveProperty("htmlLink");
  });

  it("sự kiện cho lưới tuần / tháng cũng mang htmlLink", () => {
    const [event] = toRangeCalendarEvents([timed({ htmlLink: GOOD })], { timeZone: VN });
    expect(event?.htmlLink).toBe(GOOD);
  });
});

