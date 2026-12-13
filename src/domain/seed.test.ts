import { describe, expect, it } from "vitest";
import { isEventColor } from "@/shared/utils/calendar-events";
import { addIsoDays, isoDaysBetween, isoWeekday, startOfWeek } from "@/shared/utils/calendar-window";
import { SAMPLE_EVENTS, sampleRangeEvents } from "./seed";
import type { ISODate } from "@/shared/types/types";

/** Vài ngày neo phủ đủ 7 thứ, biên tháng, biên năm và ngày 29/02 của năm nhuận. */
const ANCHORS: ISODate[] = [
  "2026-03-09", // thứ Hai
  "2026-03-10", // thứ Ba
  "2026-03-11", // thứ Tư
  "2026-03-12", // thứ Năm
  "2026-03-13", // thứ Sáu
  "2026-03-14", // thứ Bảy
  "2026-03-15", // Chủ nhật
  "2026-04-01", // biên tháng (tuần vắt qua 31/03)
  "2026-02-28", // biên tháng ngược lại
  "2027-01-01", // biên năm
  "2028-02-29", // năm nhuận
];

describe("sampleRangeEvents", () => {
  it("cho 5–7 sự kiện với id duy nhất", () => {
    const events = sampleRangeEvents("2026-03-11");
    expect(events.length).toBeGreaterThanOrEqual(5);
    expect(events.length).toBeLessThanOrEqual(7);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
  });

  it("mọi sự kiện nằm trong tuần (thứ Hai → Chủ nhật) của ngày neo", () => {
    for (const today of ANCHORS) {
      const monday = startOfWeek(today);
      const sunday = addIsoDays(monday, 6);
      expect(isoWeekday(monday)).toBe(1);
      for (const event of sampleRangeEvents(today)) {
        expect(event.date >= monday).toBe(true);
        expect(event.endDate <= sunday).toBe(true);
      }
    }
  });

  it("endDate không bao giờ trước date", () => {
    for (const today of ANCHORS) {
      for (const event of sampleRangeEvents(today)) expect(event.endDate >= event.date).toBe(true);
    }
  });

  it("có đúng một sự kiện cả ngày và nó kéo dài 3 ngày", () => {
    for (const today of ANCHORS) {
      const allDay = sampleRangeEvents(today).filter((event) => event.allDay === true);
      expect(allDay).toHaveLength(1);
      expect(isoDaysBetween(allDay[0].date, allDay[0].endDate)).toBe(2);
      expect(allDay[0].end).toBe("");
    }
  });

  it("sự kiện có giờ: start dạng HH:mm, không đánh dấu allDay, nằm trong một ngày", () => {
    for (const event of sampleRangeEvents("2026-03-11").filter((e) => e.allDay !== true)) {
      expect(event.start).toMatch(/^\d{2}:\d{2}$/);
      expect(event.end).toMatch(/^\d{2}:\d{2}$/);
      expect(event.allDay).toBeUndefined();
      expect(event.endDate).toBe(event.date);
    }
  });

  it("có sự kiện ở nhiều ngày khác nhau trong tuần", () => {
    const days = new Set(sampleRangeEvents("2026-03-11").map((event) => event.date));
    expect(days.size).toBeGreaterThanOrEqual(4);
  });

  it("mọi màu đều thuộc bảng màu sự kiện", () => {
    for (const today of ANCHORS) {
      for (const event of sampleRangeEvents(today)) expect(isEventColor(event.color)).toBe(true);
    }
  });

  it("tiêu đề và phụ đề đều có nội dung", () => {
    for (const event of sampleRangeEvents("2026-03-11")) {
      expect(event.title.trim().length).toBeGreaterThan(0);
      expect(event.subtitle.trim().length).toBeGreaterThan(0);
    }
  });

  it("tất định: cùng ngày neo cho cùng kết quả, không đọc đồng hồ", () => {
    expect(sampleRangeEvents("2026-03-11")).toEqual(sampleRangeEvents("2026-03-11"));
  });

  it("mọi ngày trong cùng một tuần cho cùng kết quả", () => {
    const monday = sampleRangeEvents("2026-03-09");
    for (const offset of [1, 2, 3, 4, 5, 6]) {
      expect(sampleRangeEvents(addIsoDays("2026-03-09", offset))).toEqual(monday);
    }
  });

  it("ngày neo không đọc được → mảng rỗng, không ném", () => {
    for (const today of ["", "   ", "khong-phai-ngay", "2026-3-9", "2026-03-09T00:00:00Z"]) {
      expect(sampleRangeEvents(today)).toEqual([]);
    }
  });

  it("ngày tràn khuôn (2026-02-30) được chuẩn hoá về tuần thật", () => {
    expect(sampleRangeEvents("2026-02-30")).toEqual(sampleRangeEvents("2026-03-02"));
  });
});

describe("SAMPLE_EVENTS", () => {
  it("giữ nguyên 3 sự kiện mẫu của thẻ Tổng quan", () => {
    expect(SAMPLE_EVENTS.map((event) => event.id)).toEqual(["ev-1", "ev-2", "ev-3"]);
  });
});
