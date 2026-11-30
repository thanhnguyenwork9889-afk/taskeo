import { describe, expect, it } from "vitest";
import { DEFAULT_TIME_ZONE, dayRangeInTimeZone, formatTimeInZone, isSupportedTimeZone } from "./time-zone";

const HOUR = 3_600_000;

/** Số giờ của cửa sổ, để kiểm ngày DST dài 23 h / 25 h. */
function windowHours(range: { timeMin: string; timeMax: string }): number {
  return (Date.parse(range.timeMax) - Date.parse(range.timeMin)) / HOUR;
}

describe("isSupportedTimeZone", () => {
  it("nhận tên IANA runtime hiểu được", () => {
    expect(isSupportedTimeZone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isSupportedTimeZone("UTC")).toBe(true);
    expect(isSupportedTimeZone("America/New_York")).toBe(true);
    expect(isSupportedTimeZone("America/Argentina/Buenos_Aires")).toBe(true);
    expect(isSupportedTimeZone(DEFAULT_TIME_ZONE)).toBe(true);
  });

  it("chặn chuỗi rỗng, quá dài và ký tự lạ", () => {
    expect(isSupportedTimeZone("")).toBe(false);
    expect(isSupportedTimeZone("   ")).toBe(false);
    expect(isSupportedTimeZone("A".repeat(200))).toBe(false);
    expect(isSupportedTimeZone("Asia/Ho_Chi_Minh; DROP TABLE")).toBe(false);
    expect(isSupportedTimeZone("Asia/Ho Chi Minh")).toBe(false);
  });

  it("chặn tên không có trong dữ liệu múi giờ", () => {
    expect(isSupportedTimeZone("Not/AZone")).toBe(false);
    expect(isSupportedTimeZone("Mars/Olympus")).toBe(false);
  });

  it("chặn giá trị không phải chuỗi", () => {
    expect(isSupportedTimeZone(7)).toBe(false);
    expect(isSupportedTimeZone(null)).toBe(false);
    expect(isSupportedTimeZone(undefined)).toBe(false);
    expect(isSupportedTimeZone({ timeZone: "UTC" })).toBe(false);
    expect(isSupportedTimeZone(["UTC"])).toBe(false);
  });
});

describe("dayRangeInTimeZone", () => {
  it("cắt ngày theo UTC+7 chứ không theo UTC", () => {
    // 17:30Z ngày 30/11 đã là 00:30 ngày 01/12 ở Việt Nam.
    const range = dayRangeInTimeZone(new Date("2026-11-30T17:30:00.000Z"), "Asia/Ho_Chi_Minh");
    expect(range).toEqual({ timeMin: "2026-11-30T17:00:00Z", timeMax: "2026-12-01T17:00:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("cắt ngày theo UTC", () => {
    const range = dayRangeInTimeZone(new Date("2026-07-04T13:45:10.500Z"), "UTC");
    expect(range).toEqual({ timeMin: "2026-07-04T00:00:00Z", timeMax: "2026-07-05T00:00:00Z" });
  });

  it("cắt ngày theo America/New_York (ngày thường)", () => {
    // 03:00Z ngày 20/01 vẫn là 22:00 ngày 19/01 ở New York (EST, UTC-5).
    const range = dayRangeInTimeZone(new Date("2026-01-20T03:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2026-01-19T05:00:00Z", timeMax: "2026-01-20T05:00:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("ngày chuyển sang giờ mùa hè chỉ dài 23 h", () => {
    const range = dayRangeInTimeZone(new Date("2026-03-08T12:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2026-03-08T05:00:00Z", timeMax: "2026-03-09T04:00:00Z" });
    expect(windowHours(range)).toBe(23);
  });

  it("ngày quay lại giờ mùa đông dài 25 h", () => {
    const range = dayRangeInTimeZone(new Date("2026-11-01T12:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2026-11-01T04:00:00Z", timeMax: "2026-11-02T05:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("lấy đúng ngày khi now đúng mốc nửa đêm của múi giờ", () => {
    const range = dayRangeInTimeZone(new Date("2026-11-30T17:00:00.000Z"), "Asia/Ho_Chi_Minh");
    expect(range.timeMin).toBe("2026-11-30T17:00:00Z");
    expect(range.timeMax).toBe("2026-12-01T17:00:00Z");
  });

  it("vẫn ở ngày hôm trước khi còn một phần nghìn giây trước nửa đêm", () => {
    const range = dayRangeInTimeZone(new Date("2026-11-30T16:59:59.999Z"), "Asia/Ho_Chi_Minh");
    expect(range).toEqual({ timeMin: "2026-11-29T17:00:00Z", timeMax: "2026-11-30T17:00:00Z" });
  });

  it("trả RFC3339 UTC không có millisecond", () => {
    const range = dayRangeInTimeZone(new Date("2026-05-05T08:00:00.000Z"), "Asia/Ho_Chi_Minh");
    expect(range.timeMin).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(range.timeMax).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("vượt biên tháng và năm", () => {
    const range = dayRangeInTimeZone(new Date("2026-12-31T20:00:00.000Z"), "Asia/Ho_Chi_Minh");
    expect(range).toEqual({ timeMin: "2026-12-31T17:00:00Z", timeMax: "2027-01-01T17:00:00Z" });
  });

  it("múi giờ không dùng được thì quay về mặc định", () => {
    const now = new Date("2026-11-30T17:30:00.000Z");
    expect(dayRangeInTimeZone(now, "Not/AZone")).toEqual(dayRangeInTimeZone(now, DEFAULT_TIME_ZONE));
  });
});

describe("formatTimeInZone", () => {
  it("đệm 0 cho giờ và phút", () => {
    expect(formatTimeInZone("2026-11-30T02:05:00.000Z", "UTC")).toBe("02:05");
    expect(formatTimeInZone("2026-11-30T02:05:00.000+07:00", "Asia/Ho_Chi_Minh")).toBe("02:05");
  });

  it("nửa đêm là 00:00 chứ không phải 24:00", () => {
    expect(formatTimeInZone("2026-11-30T17:00:00.000Z", "Asia/Ho_Chi_Minh")).toBe("00:00");
    expect(formatTimeInZone("2026-11-30T00:00:00.000Z", "UTC")).toBe("00:00");
  });

  it("dùng đồng hồ 24 giờ, không AM/PM", () => {
    expect(formatTimeInZone("2026-11-30T13:00:00.000Z", "UTC")).toBe("13:00");
    expect(formatTimeInZone("2026-11-30T23:59:00.000Z", "UTC")).toBe("23:59");
  });

  it("cùng một mốc ra giờ khác nhau ở hai múi giờ", () => {
    const iso = "2026-11-30T10:30:00.000Z";
    expect(formatTimeInZone(iso, "UTC")).toBe("10:30");
    expect(formatTimeInZone(iso, "Asia/Ho_Chi_Minh")).toBe("17:30");
    expect(formatTimeInZone(iso, "America/New_York")).toBe("05:30");
  });

  it("ISO không đọc được trả chuỗi rỗng", () => {
    expect(formatTimeInZone("", "UTC")).toBe("");
    expect(formatTimeInZone("hôm nay", "UTC")).toBe("");
    expect(formatTimeInZone("2026-13-45T99:99:99Z", "UTC")).toBe("");
  });

  it("múi giờ không dùng được trả chuỗi rỗng", () => {
    expect(formatTimeInZone("2026-11-30T10:30:00.000Z", "Not/AZone")).toBe("");
  });
});
