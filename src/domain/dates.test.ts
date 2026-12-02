import { describe, expect, it } from "vitest";
import { addDays, dueDateDraftCommit, isOverdue, relativeDayLabel, toISODate } from "./dates";

describe("dates", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formats local dates as YYYY-MM-DD", () => {
    expect(toISODate(new Date(2026, 10, 5, 23, 59))).toBe("2026-11-05");
  });

  it("treats only unfinished tasks with a past due date as overdue", () => {
    const today = "2026-11-23";
    expect(isOverdue({ status: "TODO", dueDate: "2026-11-22" }, today)).toBe(true);
    expect(isOverdue({ status: "DONE", dueDate: "2026-11-22" }, today)).toBe(false);
    expect(isOverdue({ status: "TODO", dueDate: today }, today)).toBe(false);
    expect(isOverdue({ status: "TODO", dueDate: null }, today)).toBe(false);
  });

  it("labels nearby days relative to today", () => {
    expect(relativeDayLabel("2026-11-23", "2026-11-23")).toBe("Hôm nay");
    expect(relativeDayLabel("2026-11-24", "2026-11-23")).toBe("Ngày mai");
    expect(relativeDayLabel("2026-11-22", "2026-11-23")).toBe("Hôm qua");
  });
});

// Ô ngày có bản nháp (T029 · R1): chỉ ghi khi bản nháp là ngày đầy đủ, hợp lệ, khác giá trị hiện tại.
describe("dueDateDraftCommit", () => {
  it("ghi ngày đầy đủ, có thật, năm 1900–2100 khác giá trị hiện tại", () => {
    expect(dueDateDraftCommit("2026-05-01", null)).toEqual({ value: "2026-05-01" });
    expect(dueDateDraftCommit("2026-05-01", "2026-04-30")).toEqual({ value: "2026-05-01" });
    expect(dueDateDraftCommit("1900-01-01", null)).toEqual({ value: "1900-01-01" });
    expect(dueDateDraftCommit("2100-12-31", null)).toEqual({ value: "2100-12-31" });
  });

  it("không ghi năm đang gõ dở (0002 / 0020 / 0202) hay năm ngoài 1900–2100", () => {
    for (const draft of ["0002-05-01", "0020-05-01", "0202-05-01", "1899-12-31", "2101-01-01"]) {
      expect(dueDateDraftCommit(draft, null)).toBeNull();
    }
  });

  it("không ghi chuỗi sai dạng hoặc ngày không có thật", () => {
    for (const draft of ["2026-5-1", "2026-02-31", "abc", " 2026-05-01", "2026-05-01 "]) {
      expect(dueDateDraftCommit(draft, "2026-04-30")).toBeNull();
    }
  });

  it("không ghi khi bằng giá trị hiện tại", () => {
    expect(dueDateDraftCommit("2026-05-01", "2026-05-01")).toBeNull();
    expect(dueDateDraftCommit("", null)).toBeNull();
  });

  it("ô rỗng (người dùng xoá ngày) ghi null", () => {
    expect(dueDateDraftCommit("", "2026-05-01")).toEqual({ value: null });
  });

  it("ô rỗng vì trình duyệt báo ngày gõ dở (incomplete) thì không ghi", () => {
    expect(dueDateDraftCommit("", "2026-05-01", { incomplete: true })).toBeNull();
  });

  it("chuỗi chỉ có khoảng trắng không phải ô rỗng, không ghi", () => {
    expect(dueDateDraftCommit("   ", "2026-05-01")).toBeNull();
  });
});
