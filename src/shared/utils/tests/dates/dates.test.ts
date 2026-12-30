import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { addDays, DUE_YEAR_MAX, DUE_YEAR_MIN, dueDateDraftCommit, isOverdue, isValidCalendarDate, relativeDayLabel, startOfLocalDayIso, toISODate, formatFullDate, maskDayMonthYear, parseDayMonthYear } from "../../dates/dates";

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

describe("hạn hôm nay lúc khuya giờ Việt Nam", () => {
  const originalTz = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
  });

  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  const task = { status: "TODO", dueDate: "2026-12-23" } as const;

  it.each([
    ["23:30 ngày hạn", "2026-12-23T16:30:00Z", false],
    ["00:30 ngày hạn (UTC còn hôm trước)", "2026-12-22T17:30:00Z", false],
    ["00:00 ngày hôm sau (UTC vẫn là ngày hạn)", "2026-12-23T17:00:00Z", true],
  ])("%s (%s) → quá hạn: %s", (_label, instant, overdue) => {
    expect(isOverdue(task, toISODate(new Date(instant)))).toBe(overdue);
  });
});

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

  it("chuỗi chỉ có khoảng trắng không phải ô rỗng, không ghi", () => {
    expect(dueDateDraftCommit("   ", "2026-05-01")).toBeNull();
  });
});

describe("isValidCalendarDate", () => {
  it("ngày có thật, năm trong khoảng DUE_YEAR_MIN–DUE_YEAR_MAX", () => {
    expect([DUE_YEAR_MIN, DUE_YEAR_MAX]).toEqual([1900, 2100]);
    for (const value of ["2026-02-28", "2024-02-29", "1900-01-01", "2100-12-31"]) expect(isValidCalendarDate(value)).toBe(true);
  });

  it("từ chối chuỗi rỗng / khoảng trắng, sai dạng, ngày không có thật, năm ngoài khoảng", () => {
    for (const value of ["", "  ", " 2026-02-28", "2026-2-1", "2026-02-31", "2025-02-29", "0202-05-01", "1899-12-31", "2101-01-01"]) {
      expect(isValidCalendarDate(value)).toBe(false);
    }
  });

  it("dates.ts không import validation / zod", () => {
    const source = readFileSync(new URL("../../dates/dates.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/from "(zod|@\/shared\/schemas\/validation|\.\/validation)"/);
  });
});

describe("startOfLocalDayIso", () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it.each([["2026-12-03"], ["2026-01-01"], ["2026-03-08"], ["2026-11-01"], ["2028-02-29"]])(
    "returns local midnight of %s as a UTC instant",
    (date) => {
      const iso = startOfLocalDayIso(date);
      const [year, month, day] = date.split("-").map(Number);
      expect(iso).toBe(new Date(year, month - 1, day).toISOString());
      const parsed = new Date(iso);
      expect(parsed.getHours()).toBe(0);
      expect(parsed.getMinutes()).toBe(0);
      expect(parsed.getSeconds()).toBe(0);
      expect(parsed.getMilliseconds()).toBe(0);
      expect(toISODate(parsed)).toBe(date);
    },
  );

  it("returns an ISO 8601 instant ending in Z", () => {
    expect(startOfLocalDayIso("2026-12-03")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it("uses the machine time zone: Asia/Ho_Chi_Minh (UTC+7)", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    expect(new Date(2026, 11, 3).getTimezoneOffset()).toBe(-420);
    expect(startOfLocalDayIso("2026-12-03")).toBe("2026-12-02T17:00:00.000Z");
  });

  it("uses the machine time zone: America/New_York on the DST switch day", () => {
    process.env.TZ = "America/New_York";
    expect(new Date(2024, 2, 10).getTimezoneOffset()).toBe(300);
    expect(startOfLocalDayIso("2024-03-10")).toBe("2024-03-10T05:00:00.000Z");
    expect(startOfLocalDayIso("2024-03-11")).toBe("2024-03-11T04:00:00.000Z");
  });

  it("uses the machine time zone: America/New_York on the DST fall-back day", () => {
    process.env.TZ = "America/New_York";
    expect(new Date(2024, 10, 3).getTimezoneOffset()).toBe(240);
    expect(startOfLocalDayIso("2024-11-03")).toBe("2024-11-03T04:00:00.000Z");
    expect(startOfLocalDayIso("2024-11-04")).toBe("2024-11-04T05:00:00.000Z");
  });
});

describe("định dạng dd/mm/yyyy", () => {
  it("hiển thị đủ hai chữ số ngày và tháng", () => {
    expect(formatFullDate("2027-03-05")).toBe("05/03/2027");
  });

  it("đọc ngày gõ tay, từ chối ngày không có thật hoặc thiếu năm", () => {
    expect(parseDayMonthYear("5/3/2027")).toBe("2027-03-05");
    expect(parseDayMonthYear("31/02/2027")).toBeNull();
    expect(parseDayMonthYear("05/03/202")).toBeNull();
    expect(parseDayMonthYear("05/03/0202")).toBeNull();
  });

  it("tự chèn dấu / khi gõ tiếp, không chèn lại khi đang xoá", () => {
    expect(maskDayMonthYear("31", "3")).toBe("31/");
    expect(maskDayMonthYear("31/12", "31/1")).toBe("31/12/");
    expect(maskDayMonthYear("31", "31/")).toBe("31");
    expect(maskDayMonthYear("31//", "31/")).toBe("31/");
  });

  it("xoá dấu / tự chèn rồi gõ tiếp thì chèn lại", () => {
    expect(maskDayMonthYear("311", "31")).toBe("31/1");
    expect(maskDayMonthYear("31/122", "31/12")).toBe("31/12/2");
    expect(maskDayMonthYear("5/122", "5/12")).toBe("5/12/2");
  });

  it("xoá tháng giữa chuỗi thì giữ hai dấu / để gõ lại", () => {
    expect(maskDayMonthYear("15//2027", "15/03/2027")).toBe("15//2027");
    expect(maskDayMonthYear("15/0/2027", "15//2027")).toBe("15/0/2027");
  });

  it("chèn thêm vào chuỗi đã đủ thì bỏ phím đó, không cắt mất năm", () => {
    expect(maskDayMonthYear("215/03/2027", "15/03/2027")).toBe("15/03/2027");
  });

  it("dán ngày kèm chữ thừa vẫn giữ được ngày", () => {
    for (const pasted of ["31/12/2027.", "31/12/2027 10:00", "Hạn: 31/12/2027.", "2027-12-31T00:00"]) {
      expect(maskDayMonthYear(pasted, "")).toBe("31/12/2027");
    }
    expect(maskDayMonthYear("31/12/2027.", "01/05/2026")).toBe("31/12/2027");
    for (const pasted of ["Hạn - 31/12/2027", "T. 31/12/2027"]) expect(maskDayMonthYear(pasted, "")).toBe("31/12/2027");
    for (const pasted of ["5/4/2027.", "5/4/2027 10:00"]) expect(maskDayMonthYear(pasted, "")).toBe("5/4/2027");
    expect(maskDayMonthYear("1215/03/2027", "15/03/2027")).toBe("15/03/2027");
  });

  it("nhận chuỗi dán: 8 chữ số, dấu - hoặc ., và dạng YYYY-MM-DD", () => {
    expect(maskDayMonthYear("31122027", "")).toBe("31/12/2027");
    expect(maskDayMonthYear("31-12.2027", "")).toBe("31/12/2027");
    expect(maskDayMonthYear("2027-12-31", "")).toBe("31/12/2027");
  });
});
