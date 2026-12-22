import { describe, expect, it } from "vitest";
import { RANGE_EVENTS_LIMIT } from "@/shared/utils/calendar-events";
import { WEEK_START_DAY, type CalendarView } from "@/shared/utils/calendar-window";
import {
  CALENDAR_DIRECTION_LABEL,
  CALENDAR_TRUNCATED_NOTE,
  CALENDAR_VIEW_LABEL,
  CALENDAR_WEEKDAYS,
  PAGE_TITLE,
  REVOKED_GRANT_MESSAGE,
  SEARCH_GROUP_LABEL,
  TARGET_MISSING_LABEL,
  calendarTruncatedNote,
  TARGET_MISSING_TITLE,
  UNLINK_LABEL,
  unlinkAriaLabel,
  unlinkedMessage,
} from "@/shared/constants/labels";
import { SEARCH_GROUP_ORDER } from "@/shared/utils/search";

// Nhãn tiếng Việt theo `CalendarView` + nhãn thứ trong tuần (T021 · R2 / R11): chúng từ
// `modules/calendar/*` chuyển về đây, nên ghim lại đúng chuỗi đang hiện trên giao diện —
// `calendarPageTitle` ghép `CALENDAR_VIEW_LABEL` vào `<title>` và `<h1>`, đổi chuỗi là đổi
// tiêu đề trang.

const VIEWS: readonly CalendarView[] = ["day", "week", "month"];

describe("CALENDAR_VIEW_LABEL", () => {
  it("đúng nhãn của ba cách xem", () => {
    expect(CALENDAR_VIEW_LABEL).toEqual({ day: "Ngày", week: "Tuần", month: "Tháng" });
  });

  it("có nhãn không rỗng cho mọi cách xem", () => {
    for (const view of VIEWS) expect(CALENDAR_VIEW_LABEL[view].trim().length).toBeGreaterThan(0);
  });
});

describe("CALENDAR_DIRECTION_LABEL", () => {
  it("nhãn hướng nói rõ trước / sau cái gì", () => {
    expect(CALENDAR_DIRECTION_LABEL).toEqual({
      day: { previous: "Ngày trước", next: "Ngày sau" },
      week: { previous: "Tuần trước", next: "Tuần sau" },
      month: { previous: "Tháng trước", next: "Tháng sau" },
    });
  });

  it("mỗi hướng của mỗi cách xem đều có nhãn riêng, không rỗng", () => {
    for (const view of VIEWS) {
      const { previous, next } = CALENDAR_DIRECTION_LABEL[view];
      expect(previous.trim().length).toBeGreaterThan(0);
      expect(next.trim().length).toBeGreaterThan(0);
      expect(previous).not.toBe(next);
    }
  });
});

describe("CALENDAR_WEEKDAYS", () => {
  it("7 thứ, bắt đầu thứ Hai (trùng WEEK_START_DAY)", () => {
    expect(WEEK_START_DAY).toBe(1);
    expect(CALENDAR_WEEKDAYS).toHaveLength(7);
    expect(CALENDAR_WEEKDAYS[0]).toEqual({ short: "T2", full: "Thứ Hai" });
    expect(CALENDAR_WEEKDAYS[6]).toEqual({ short: "CN", full: "Chủ nhật" });
  });

  it("nhãn ngắn hiện trên lưới, nhãn đầy đủ cho trình đọc màn hình", () => {
    expect(CALENDAR_WEEKDAYS.map((day) => day.short)).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
    expect(CALENDAR_WEEKDAYS.map((day) => day.full)).toEqual([
      "Thứ Hai",
      "Thứ Ba",
      "Thứ Tư",
      "Thứ Năm",
      "Thứ Sáu",
      "Thứ Bảy",
      "Chủ nhật",
    ]);
  });

  it("nhãn ngắn là key React của hàng nhãn thứ nên phải đôi một khác nhau", () => {
    expect(new Set(CALENDAR_WEEKDAYS.map((day) => day.short)).size).toBe(CALENDAR_WEEKDAYS.length);
  });
});

describe("SEARCH_GROUP_LABEL", () => {
  it("đủ nhãn cho cả 4 nhóm kết quả của hộp thoại tìm kiếm", () => {
    expect(SEARCH_GROUP_LABEL).toEqual({
      task: "Công việc",
      project: "Dự án",
      space: "Không gian",
      doc: "Tài liệu",
    });
    expect(Object.keys(SEARCH_GROUP_LABEL)).toHaveLength(SEARCH_GROUP_ORDER.length);
  });

  it("mọi nhóm trong SEARCH_GROUP_ORDER có nhãn không rỗng và đôi một khác nhau", () => {
    const labels = SEARCH_GROUP_ORDER.map((group) => SEARCH_GROUP_LABEL[group]);
    for (const label of labels) expect(label.trim().length).toBeGreaterThan(0);
    expect(new Set(labels).size).toBe(SEARCH_GROUP_ORDER.length);
  });
});

describe("nhãn bỏ gắn / file gốc đã xoá (T035)", () => {
  it("đúng chuỗi hiển thị", () => {
    expect(UNLINK_LABEL).toBe("Bỏ gắn");
    expect(TARGET_MISSING_LABEL).toBe("File gốc đã bị xoá");
    expect(TARGET_MISSING_TITLE).toMatch(/thùng rác/);
    expect(TARGET_MISSING_TITLE).toMatch(/bỏ gắn/i);
  });

  it("ghép tên file", () => {
    expect(unlinkAriaLabel("Đề cương")).toBe("Bỏ gắn Đề cương");
    expect(unlinkedMessage("Đề cương")).toBe("Đã bỏ gắn “Đề cương”");
  });
});

describe("ghi chú lịch bị cắt (T038)", () => {
  it("ghép đúng số sự kiện vào câu", () => {
    expect(calendarTruncatedNote(2000)).toBe("Lịch quá dày: chỉ hiện tối đa 2000 sự kiện đầu của khoảng này");
    expect(calendarTruncatedNote(250)).toBe("Lịch quá dày: chỉ hiện tối đa 250 sự kiện đầu của khoảng này");
  });

  it("câu trên trang Lịch lấy số từ RANGE_EVENTS_LIMIT", () => {
    expect(CALENDAR_TRUNCATED_NOTE).toBe(calendarTruncatedNote(RANGE_EVENTS_LIMIT));
    expect(CALENDAR_TRUNCATED_NOTE).toContain(String(RANGE_EVENTS_LIMIT));
  });
});

describe("câu báo quyền Google bị thu hồi (T060 · R13)", () => {
  it("có câu riêng cho từng loại, nhắc kết nối lại", () => {
    expect(REVOKED_GRANT_MESSAGE.drive).toContain("Google Drive");
    expect(REVOKED_GRANT_MESSAGE.calendar).toContain("Google Calendar");
    expect(REVOKED_GRANT_MESSAGE.drive).toContain("kết nối lại");
    expect(REVOKED_GRANT_MESSAGE.calendar).toContain("kết nối lại");
  });
});

describe("tiêu đề tab của các trang (T073)", () => {
  it("mọi tiêu đề có nội dung và không trùng đuôi tên app", () => {
    for (const title of Object.values(PAGE_TITLE)) {
      expect(title.trim()).not.toBe("");
      expect(title).not.toContain("Taskeo");
    }
  });
});
