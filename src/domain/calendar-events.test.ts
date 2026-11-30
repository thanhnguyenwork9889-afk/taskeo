import { describe, expect, it } from "vitest";
import {
  ALL_DAY_LABEL,
  CALENDAR_EVENT_FIELDS,
  CALENDAR_NOT_CONNECTED_CODE,
  DEFAULT_EVENT_COLOR,
  EVENT_COLOR_BY_ID,
  TODAY_EVENTS_LIMIT,
  UNTITLED_EVENT_TITLE,
  isEventColor,
  toTodayCalendarEvents,
} from "./calendar-events";

/** Múi giờ truyền tường minh ở mọi test, không dựa vào `process.env.TZ`. */
const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

/** 2026-03-10T02:00:00Z = 09:00 ở Việt Nam (UTC+7) và 22:00 ngày 09/03 ở New York (EDT, UTC-4). */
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
      "timeZone,items(id,summary,location,status,colorId,start(dateTime,date),end(dateTime,date))",
    );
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
    const [vn] = toTodayCalendarEvents([timed()], { timeZone: VN });
    const [ny] = toTodayCalendarEvents([timed()], { timeZone: NY });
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
