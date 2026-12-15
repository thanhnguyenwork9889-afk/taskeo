import { describe, expect, it } from "vitest";
import {
  CALENDAR_EVENTS_NOT_CONNECTED_CODE,
  NO_DUE_DATE_CODE,
  buildTaskCalendarEvent,
  calendarEventIdFromBytes,
  isCalendarEventId,
} from "./calendar-task-event";

const TASK = { id: "t-42", title: "Nộp báo cáo quý", dueDate: "2026-12-24" };

describe("mã lỗi", () => {
  it("khớp mã mà route trả về", () => {
    expect(NO_DUE_DATE_CODE).toBe("no_due_date");
    expect(CALENDAR_EVENTS_NOT_CONNECTED_CODE).toBe("calendar_events_not_connected");
  });
});

describe("buildTaskCalendarEvent", () => {
  it("dựng sự kiện cả ngày từ công việc", () => {
    expect(buildTaskCalendarEvent(TASK)).toEqual({
      summary: "Nộp báo cáo quý",
      start: { date: "2026-12-24" },
      end: { date: "2026-12-25" },
      transparency: "transparent",
      extendedProperties: { private: { taskeoTaskId: "t-42" } },
    });
  });

  it("không chặn lịch rảnh / bận", () => {
    expect(buildTaskCalendarEvent(TASK).transparency).toBe("transparent");
  });

  it("ngày kết thúc là hạn chót + 1 (Google tính exclusive)", () => {
    const event = buildTaskCalendarEvent(TASK);
    expect(event.start.date).toBe(TASK.dueDate);
    expect(event.end.date).not.toBe(event.start.date);
    expect(event.end.date).toBe("2026-12-25");
  });

  it.each([
    ["qua năm", "2026-12-31", "2027-01-01"],
    ["sang 29/02 năm nhuận", "2028-02-28", "2028-02-29"],
    ["từ 29/02 năm nhuận", "2028-02-29", "2028-03-01"],
    ["28/02 năm thường sang 01/03", "2026-02-28", "2026-03-01"],
  ])("ranh giới %s: %s → %s", (_label, dueDate, end) => {
    const event = buildTaskCalendarEvent({ ...TASK, dueDate });
    expect(event.start.date).toBe(dueDate);
    expect(event.end.date).toBe(end);
  });

  it("giữ nguyên tên công việc làm summary", () => {
    expect(buildTaskCalendarEvent({ ...TASK, title: "  Có khoảng trắng  " }).summary).toBe("  Có khoảng trắng  ");
  });

  it("không sửa object đầu vào và trả object mới mỗi lần", () => {
    const input = Object.freeze({ ...TASK });
    const first = buildTaskCalendarEvent(input);
    const second = buildTaskCalendarEvent(input);
    expect(input).toEqual(TASK);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.start).not.toBe(second.start);
  });
});

describe("calendarEventIdFromBytes", () => {
  it("mã hoá base32hex chữ thường, không đệm", () => {
    // 0x00 0x44 0x32 0x14 0xc7 = 00000 00001 00010 00011 00100 00101 00110 00111
    expect(calendarEventIdFromBytes(Uint8Array.from([0x00, 0x44, 0x32, 0x14, 0xc7]))).toBe("01234567");
    expect(calendarEventIdFromBytes(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff]))).toBe("vvvvvvvv");
  });

  it("16 byte ngẫu nhiên cho id 26 ký tự hợp lệ", () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, index) => (index * 37 + 11) % 256);
    const id = calendarEventIdFromBytes(bytes);
    expect(id).toHaveLength(26);
    expect(id !== null && isCalendarEventId(id)).toBe(true);
  });

  it("trả null khi quá ít byte để đủ 5 ký tự", () => {
    expect(calendarEventIdFromBytes(new Uint8Array(0))).toBeNull();
    expect(calendarEventIdFromBytes(new Uint8Array(2))).toBeNull();
    expect(calendarEventIdFromBytes(new Uint8Array(3))).toHaveLength(5);
  });

  it("trả null khi id vượt 1024 ký tự", () => {
    expect(calendarEventIdFromBytes(new Uint8Array(640))).toHaveLength(1024);
    expect(calendarEventIdFromBytes(new Uint8Array(641))).toBeNull();
  });

  it("không sửa mảng byte đầu vào", () => {
    const bytes = Uint8Array.from([1, 2, 3, 4, 5]);
    calendarEventIdFromBytes(bytes);
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("isCalendarEventId", () => {
  it("nhận a–v và 0–9, dài 5–1024", () => {
    expect(isCalendarEventId("abcde")).toBe(true);
    expect(isCalendarEventId("0123456789abcdefghijklmnopqrstuv")).toBe(true);
    expect(isCalendarEventId("a".repeat(1024))).toBe(true);
  });

  it("từ chối chuỗi rỗng, khoảng trắng, quá ngắn / quá dài, ký tự ngoài bảng", () => {
    expect(isCalendarEventId("")).toBe(false);
    expect(isCalendarEventId("     ")).toBe(false);
    expect(isCalendarEventId("abcd")).toBe(false);
    expect(isCalendarEventId("a".repeat(1025))).toBe(false);
    expect(isCalendarEventId("abcdw")).toBe(false);
    expect(isCalendarEventId("ABCDE")).toBe(false);
    expect(isCalendarEventId("abc-de")).toBe(false);
    expect(isCalendarEventId(" abcde")).toBe(false);
  });
});
