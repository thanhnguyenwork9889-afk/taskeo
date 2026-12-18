import { describe, expect, it } from "vitest";
import { calendarWindow } from "@/shared/utils/calendar-window";
import {
  CELL_EVENT_LIMIT,
  EMPTY_DAY_EVENTS,
  calendarCells,
  eventsByDay,
  type CalendarDayEvents,
} from "./calendar-grid";
import type { CalendarRangeEvent, ISODate } from "@/shared/types/types";

/** Tuần đã ghim: 30/11/2026 là thứ Hai, 06/12/2026 là Chủ nhật cùng tuần. */
const WEEK = calendarWindow("week", "2026-12-02");
/** Tháng 11/2026: ngày 1 là Chủ nhật nên lưới chạy 26/10 → 06/12 (6 + 30 + 6 = 42 ô). */
const MONTH = calendarWindow("month", "2026-11-15");

const WEEK_DATES = [
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
  "2026-12-06",
];

/** Sự kiện có khoảng ngày cho test; `endDate` vắng thì bằng `date` (sự kiện một ngày). */
function makeEvent(fields: { id: string; date: ISODate } & Partial<CalendarRangeEvent>): CalendarRangeEvent {
  const { id, date, endDate, start, end, title, subtitle, color, allDay } = fields;
  const event: CalendarRangeEvent = {
    id,
    date,
    endDate: endDate ?? date,
    start: start ?? "09:00",
    end: end ?? "10:00",
    title: title ?? "Họp nhóm",
    subtitle: subtitle ?? "",
    color: color ?? "#7960CE",
  };
  return allDay === undefined ? event : { ...event, allDay };
}

/** Id các sự kiện của một ô, theo đúng thứ tự `eventsByDay` trả về. */
function idsOf(byDay: Map<ISODate, CalendarDayEvents>, date: ISODate): string[] {
  return (byDay.get(date) ?? EMPTY_DAY_EVENTS).events.map((event) => event.id);
}

describe("CELL_EVENT_LIMIT", () => {
  it("là 3 sự kiện mỗi ô", () => {
    expect(CELL_EVENT_LIMIT).toBe(3);
  });
});

describe("calendarCells", () => {
  it("cửa sổ tuần ra đúng 7 ô theo dãy ngày của tuần", () => {
    const cells = calendarCells(WEEK, "2026-12-02");
    expect(cells).toHaveLength(7);
    expect(cells.map((cell) => cell.date)).toEqual(WEEK_DATES);
  });

  it("cửa sổ tháng ra đúng 42 ô liền mạch từ from tới to", () => {
    const cells = calendarCells(MONTH, "2026-11-15");
    expect(cells).toHaveLength(42);
    expect(cells[0]?.date).toBe(MONTH.from);
    expect(cells[41]?.date).toBe(MONTH.to);
    expect(new Set(cells.map((cell) => cell.date)).size).toBe(42);
  });

  it("tháng 11/2026: 6 ô tràn đầu, 30 ô trong tháng, 6 ô tràn cuối", () => {
    const cells = calendarCells(MONTH, "2026-11-15");
    const flags = cells.map((cell) => cell.inCurrentMonth);
    expect(flags.filter(Boolean)).toHaveLength(30);
    expect(flags.slice(0, 6)).toEqual([false, false, false, false, false, false]);
    expect(flags.slice(6, 36).every(Boolean)).toBe(true);
    expect(flags.slice(36)).toEqual([false, false, false, false, false, false]);
    expect(cells[6]?.date).toBe("2026-11-01");
    expect(cells[35]?.date).toBe("2026-11-30");
  });

  it("tháng 02/2026: 6 ô tràn đầu, 28 ô trong tháng, 8 ô tràn cuối", () => {
    const february = calendarWindow("month", "2026-02-10");
    const cells = calendarCells(february, "2026-02-10");
    expect([cells[0]?.date, cells[41]?.date]).toEqual(["2026-01-26", "2026-03-08"]);
    const flags = cells.map((cell) => cell.inCurrentMonth);
    expect(flags.filter(Boolean)).toHaveLength(28);
    expect(flags.slice(0, 6).some(Boolean)).toBe(false);
    expect(flags.slice(34).some(Boolean)).toBe(false);
    expect(cells[6]?.date).toBe("2026-02-01");
  });

  it("tuần vắt qua hai tháng: inCurrentMonth tính theo tháng của anchor", () => {
    const inDecember = calendarCells(WEEK, "2026-12-02").map((cell) => cell.inCurrentMonth);
    expect(inDecember).toEqual([false, true, true, true, true, true, true]);

    // Cùng một tuần nhưng neo ở 30/11: chỉ ô 30/11 thuộc "tháng đang xem".
    const inNovember = calendarCells(calendarWindow("week", "2026-11-30"), "2026-12-02");
    expect(inNovember.map((cell) => cell.date)).toEqual(WEEK_DATES);
    expect(inNovember.map((cell) => cell.inCurrentMonth)).toEqual([true, false, false, false, false, false, false]);
  });

  it("isToday đúng một ô khi hôm nay nằm trong cửa sổ", () => {
    const cells = calendarCells(MONTH, "2026-12-01");
    expect(cells.filter((cell) => cell.isToday)).toHaveLength(1);
    expect(cells.find((cell) => cell.isToday)?.date).toBe("2026-12-01");
  });

  it("không ô nào là hôm nay khi today ngoài cửa sổ hoặc không đọc được", () => {
    expect(calendarCells(WEEK, "2026-12-07").some((cell) => cell.isToday)).toBe(false);
    expect(calendarCells(WEEK, "2026-11-29").some((cell) => cell.isToday)).toBe(false);
    expect(calendarCells(WEEK, "").some((cell) => cell.isToday)).toBe(false);
    expect(calendarCells(WEEK, "2026-12-02T00:00:00Z").some((cell) => cell.isToday)).toBe(false);
  });

  it("cửa sổ suy biến (anchor không đọc được) vẫn ra một ô, không ném", () => {
    const cells = calendarCells(calendarWindow("week", "hôm nay"), "2026-12-02");
    expect(cells).toHaveLength(1);
    expect(cells[0]?.date).toBe("hôm nay");
    expect(cells[0]?.isToday).toBe(false);
  });
});

describe("eventsByDay", () => {
  it("mảng rỗng ra Map rỗng", () => {
    expect(eventsByDay([], WEEK).size).toBe(0);
  });

  it("sự kiện một ngày chỉ vào ô của ngày đó, hiddenCount 0", () => {
    const event = makeEvent({ id: "e1", date: "2026-12-02" });
    const byDay = eventsByDay([event], WEEK);
    expect(byDay.size).toBe(1);
    expect(byDay.get("2026-12-02")).toEqual({ events: [event], hiddenCount: 0 });
  });

  it("không tạo key cho ngày không có sự kiện (người dùng tự dùng EMPTY_DAY_EVENTS)", () => {
    const byDay = eventsByDay([makeEvent({ id: "e1", date: "2026-12-02" })], WEEK);
    expect(byDay.has("2026-12-01")).toBe(false);
    expect(byDay.get("2026-12-01")).toBeUndefined();
    expect(EMPTY_DAY_EVENTS).toEqual({ events: [], hiddenCount: 0 });
    expect(Object.isFrozen(EMPTY_DAY_EVENTS)).toBe(true);
    expect(Object.isFrozen(EMPTY_DAY_EVENTS.events)).toBe(true);
  });

  it("sự kiện cả ngày 3 ngày nằm ở đúng 3 ô", () => {
    const event = makeEvent({
      id: "e1",
      date: "2026-12-01",
      endDate: "2026-12-03",
      start: "Cả ngày",
      end: "",
      allDay: true,
    });
    const byDay = eventsByDay([event], WEEK);
    expect([...byDay.keys()].sort()).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    for (const date of ["2026-12-01", "2026-12-02", "2026-12-03"]) {
      expect(byDay.get(date)).toEqual({ events: [event], hiddenCount: 0 });
    }
  });

  it("sự kiện tràn ra ngoài cả hai biên chỉ vào các ngày trong cửa sổ", () => {
    const event = makeEvent({ id: "e1", date: "2026-11-25", endDate: "2026-12-10", allDay: true });
    const byDay = eventsByDay([event], WEEK);
    expect([...byDay.keys()].sort()).toEqual(WEEK_DATES);
  });

  it("sự kiện chạm một biên chỉ lấy phần giao với cửa sổ", () => {
    const before = makeEvent({ id: "e1", date: "2026-11-28", endDate: "2026-12-01", allDay: true });
    const after = makeEvent({ id: "e2", date: "2026-12-05", endDate: "2026-12-09", allDay: true });
    const byDay = eventsByDay([before, after], WEEK);
    expect(idsOf(byDay, "2026-11-30")).toEqual(["e1"]);
    expect(idsOf(byDay, "2026-12-01")).toEqual(["e1"]);
    expect(idsOf(byDay, "2026-12-02")).toEqual([]);
    expect(idsOf(byDay, "2026-12-05")).toEqual(["e2"]);
    expect(idsOf(byDay, "2026-12-06")).toEqual(["e2"]);
  });

  it("sự kiện nằm hoàn toàn ngoài cửa sổ không vào ô nào", () => {
    const earlier = makeEvent({ id: "e1", date: "2026-11-20", endDate: "2026-11-29", allDay: true });
    const later = makeEvent({ id: "e2", date: "2026-12-07", endDate: "2026-12-20", allDay: true });
    expect(eventsByDay([earlier, later], WEEK).size).toBe(0);
  });

  it("endDate trước date (dữ liệu lệch) chỉ vào ô của date", () => {
    const event = makeEvent({ id: "e1", date: "2026-12-03", endDate: "2026-12-01" });
    const byDay = eventsByDay([event], WEEK);
    expect([...byDay.keys()]).toEqual(["2026-12-03"]);
  });

  it("endDate không đọc được chỉ vào ô của date", () => {
    const event = makeEvent({ id: "e1", date: "2026-12-03", endDate: "" });
    expect([...eventsByDay([event], WEEK).keys()]).toEqual(["2026-12-03"]);
  });

  it("thứ tự trong ô: cả ngày trước, rồi start tăng, rồi title, rồi id", () => {
    const date = "2026-12-02";
    const ordered = [
      makeEvent({ id: "a2", date, start: "Cả ngày", end: "", title: "Nghỉ phép", allDay: true }),
      makeEvent({ id: "a1", date, start: "Cả ngày", end: "", title: "Review quý", allDay: true }),
      makeEvent({ id: "t3", date, start: "08:00", title: "Daily" }),
      makeEvent({ id: "t1", date, start: "09:00", title: "Họp nhóm" }),
      makeEvent({ id: "t2", date, start: "09:00", title: "Họp nhóm" }),
      makeEvent({ id: "t0", date, start: "09:00", title: "Phỏng vấn" }),
    ];
    const expected = ["a2", "a1", "t3", "t1", "t2", "t0"];
    expect(idsOf(eventsByDay(ordered, WEEK, 10), date)).toEqual(expected);
  });

  it("thứ tự không đổi khi input đảo ngược hay xáo trộn", () => {
    const date = "2026-12-02";
    const events = [
      makeEvent({ id: "t2", date, start: "09:00", title: "Họp nhóm" }),
      makeEvent({ id: "a1", date, start: "Cả ngày", end: "", title: "Review quý", allDay: true }),
      makeEvent({ id: "t0", date, start: "09:00", title: "Phỏng vấn" }),
      makeEvent({ id: "t3", date, start: "08:00", title: "Daily" }),
      makeEvent({ id: "t1", date, start: "09:00", title: "Họp nhóm" }),
      makeEvent({ id: "a2", date, start: "Cả ngày", end: "", title: "Nghỉ phép", allDay: true }),
    ];
    const expected = ["a2", "a1", "t3", "t1", "t2", "t0"];
    expect(idsOf(eventsByDay(events, WEEK, 10), date)).toEqual(expected);
    expect(idsOf(eventsByDay([...events].reverse(), WEEK, 10), date)).toEqual(expected);
    expect(eventsByDay(events, WEEK, 10)).toEqual(eventsByDay([...events].reverse(), WEEK, 10));
  });

  it("quá CELL_EVENT_LIMIT thì cắt và đếm phần ẩn", () => {
    const date = "2026-12-02";
    const events = ["08:00", "09:00", "10:00", "11:00", "12:00"].map((start, index) =>
      makeEvent({ id: `e${index}`, date, start }),
    );
    const cell = eventsByDay(events, WEEK).get(date);
    expect(cell?.events.map((event) => event.id)).toEqual(["e0", "e1", "e2"]);
    expect(cell?.hiddenCount).toBe(2);
  });

  it("hiddenCount tính riêng từng ô", () => {
    const events = [
      ...["08:00", "09:00", "10:00", "11:00"].map((start, index) =>
        makeEvent({ id: `a${index}`, date: "2026-12-02", start }),
      ),
      makeEvent({ id: "b0", date: "2026-12-03" }),
    ];
    const byDay = eventsByDay(events, WEEK);
    expect(byDay.get("2026-12-02")?.hiddenCount).toBe(1);
    expect(byDay.get("2026-12-03")?.hiddenCount).toBe(0);
  });

  it("limit 2 cắt còn 2 sự kiện", () => {
    const date = "2026-12-02";
    const events = ["08:00", "09:00", "10:00"].map((start, index) => makeEvent({ id: `e${index}`, date, start }));
    expect(eventsByDay(events, WEEK, 2).get(date)).toEqual({
      events: [events[0], events[1]],
      hiddenCount: 1,
    });
  });

  it("limit 0 hoặc âm: mọi ô rỗng, hiddenCount là tổng sự kiện của ô", () => {
    const events = [
      makeEvent({ id: "a0", date: "2026-12-02", start: "08:00" }),
      makeEvent({ id: "a1", date: "2026-12-02", start: "09:00" }),
      makeEvent({ id: "b0", date: "2026-12-03" }),
    ];
    for (const limit of [0, -1, -42]) {
      const byDay = eventsByDay(events, WEEK, limit);
      expect(byDay.get("2026-12-02")).toEqual({ events: [], hiddenCount: 2 });
      expect(byDay.get("2026-12-03")).toEqual({ events: [], hiddenCount: 1 });
    }
  });

  it("limit không phải số nguyên quay về CELL_EVENT_LIMIT", () => {
    const date = "2026-12-02";
    const events = ["08:00", "09:00", "10:00", "11:00"].map((start, index) =>
      makeEvent({ id: `e${index}`, date, start }),
    );
    for (const limit of [undefined, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const cell = eventsByDay(events, WEEK, limit).get(date);
      expect(cell?.events).toHaveLength(CELL_EVENT_LIMIT);
      expect(cell?.hiddenCount).toBe(1);
    }
  });

  it("không sửa mảng đầu vào cũng không sửa phần tử nào của nó", () => {
    const first = Object.freeze(
      makeEvent({ id: "e0", date: "2026-12-01", endDate: "2026-12-03", start: "Cả ngày", end: "", allDay: true }),
    );
    const second = makeEvent({ id: "e1", date: "2026-12-02", start: "08:00" });
    const events = Object.freeze([first, second]);
    const snapshot = structuredClone([first, second]);

    expect(() => eventsByDay(events, WEEK)).not.toThrow();
    expect(events).toEqual(snapshot);
    expect(events[0]).toBe(first);
    expect(events[1]).toBe(second);
  });

  it("cửa sổ tháng dày đặc: 250 sự kiện phủ cả 42 ngày", () => {
    const events = Array.from({ length: 250 }, (_, index) =>
      makeEvent({
        id: `e${String(index).padStart(3, "0")}`,
        date: MONTH.from,
        endDate: MONTH.to,
        start: `${String(index % 24).padStart(2, "0")}:00`,
      }),
    );
    const byDay = eventsByDay(events, MONTH);
    expect(byDay.size).toBe(42);
    for (const cell of calendarCells(MONTH, "2026-11-15")) {
      expect(byDay.get(cell.date)?.events).toHaveLength(CELL_EVENT_LIMIT);
      expect(byDay.get(cell.date)?.hiddenCount).toBe(247);
    }
  });
});

describe("eventsByDay · sự kiện có giờ kéo nhiều ngày", () => {
  const long = Object.freeze(
    makeEvent({ id: "long", date: "2026-12-01", endDate: "2026-12-03", start: "22:00", end: "09:00" }),
  );
  const morning = (date: ISODate) => makeEvent({ id: `m-${date}`, date, start: "08:00" });
  const allDayEvent = makeEvent({
    id: "off",
    date: "2026-12-03",
    start: "Cả ngày",
    end: "",
    title: "Nghỉ",
    allDay: true,
  });

  it("mỗi ô mang nhãn theo vị trí, không sửa object gốc", () => {
    const byDay = eventsByDay([long], WEEK);
    const cell = (date: ISODate) => byDay.get(date)?.events[0];
    expect(cell("2026-12-01")).toMatchObject({ start: "22:00" });
    expect(cell("2026-12-02")).toMatchObject({ allDay: true, start: "Cả ngày" });
    expect(cell("2026-12-03")).toMatchObject({ endsToday: true, end: "09:00" });
    expect(long.start).toBe("22:00");
  });

  it("ô ngày giữa xếp như cả ngày; ô ngày cuối sau cả ngày và trước giờ khác", () => {
    const early = makeEvent({ id: "zero", date: "2026-12-03", start: "00:00", title: "A" });
    const byDay = eventsByDay([morning("2026-12-02"), long, early, allDayEvent], WEEK);
    expect(idsOf(byDay, "2026-12-02")).toEqual(["long", "m-2026-12-02"]);
    expect(idsOf(byDay, "2026-12-03")).toEqual(["off", "long", "zero"]);
  });

  it("bắt đầu trước cửa sổ lưới: ô đầu cửa sổ là ngày giữa, không hiện giờ bắt đầu", () => {
    const before = makeEvent({ id: "b", date: "2026-11-28", endDate: "2026-12-01", start: "22:00", end: "09:00" });
    const byDay = eventsByDay([before], WEEK);
    expect(byDay.get("2026-11-30")?.events[0]).toMatchObject({ allDay: true });
    expect(byDay.get("2026-12-01")?.events[0]).toMatchObject({ endsToday: true });
  });
});

describe("eventsByDay · nhóm đến HH:mm", () => {
  it("xếp theo giờ kết thúc tăng dần rồi tiêu đề", () => {
    const ending = (id: string, title: string, end: string) =>
      makeEvent({ id, title, end, start: "22:00", date: "2026-12-01", endDate: "2026-12-02" });
    const byDay = eventsByDay([ending("late", "A", "12:00"), ending("b", "B", "09:00"), ending("a", "A", "09:00")], WEEK);
    expect(idsOf(byDay, "2026-12-02")).toEqual(["a", "b", "late"]);
  });
});
