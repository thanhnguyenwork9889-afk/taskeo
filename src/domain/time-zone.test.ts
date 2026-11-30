import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  dayRangeInTimeZone,
  formatTimeInZone,
  isSupportedTimeZone,
  normalizeTimeZone,
} from "./time-zone";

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

describe("normalizeTimeZone", () => {
  it("gộp mọi biến thể hoa thường về một tên canonical", () => {
    const canonical = normalizeTimeZone("Asia/Ho_Chi_Minh");
    expect(canonical).not.toBeNull();
    expect(normalizeTimeZone("asia/ho_chi_minh")).toBe(canonical);
    expect(normalizeTimeZone("ASIA/HO_CHI_MINH")).toBe(canonical);
    expect(normalizeTimeZone("aSiA/hO_cHi_MiNh")).toBe(canonical);
    expect(normalizeTimeZone(DEFAULT_TIME_ZONE)).toBe(canonical);
  });

  // Ghim sự thật đã làm T020 phải hoàn nguyên một thay đổi ở route: "canonical" của ICU là bí
  // danh cũ, nên kết quả KHÔNG an toàn để gửi cho dịch vụ ngoài (xem JSDoc của hàm).
  it("trả bí danh cũ của ICU, không phải tên IANA hiện đại", () => {
    expect(normalizeTimeZone(DEFAULT_TIME_ZONE)).not.toBe(DEFAULT_TIME_ZONE);
    expect(normalizeTimeZone("Asia/Ho_Chi_Minh")).toBe("Asia/Saigon");
    expect(normalizeTimeZone("Asia/Kolkata")).toBe("Asia/Calcutta");
  });

  it("không idempotent với dạng offset: kết quả bị chính regex tên từ chối", () => {
    expect(normalizeTimeZone("+07")).toBe("+07:00");
    expect(normalizeTimeZone("+07:00")).toBeNull();
  });

  it("giữ tên đã canonical và nhận bí danh", () => {
    expect(normalizeTimeZone("UTC")).toBe("UTC");
    expect(normalizeTimeZone("utc")).toBe("UTC");
    expect(normalizeTimeZone("US/Pacific")).toBe(normalizeTimeZone("America/Los_Angeles"));
    expect(normalizeTimeZone("+07")).toBe(normalizeTimeZone("+0700"));
  });

  it("trả null cho giá trị không dùng được", () => {
    expect(normalizeTimeZone("Not/AZone")).toBeNull();
    expect(normalizeTimeZone("")).toBeNull();
    expect(normalizeTimeZone("A".repeat(200))).toBeNull();
    expect(normalizeTimeZone("Asia/Ho Chi Minh")).toBeNull();
    expect(normalizeTimeZone(7)).toBeNull();
    expect(normalizeTimeZone(null)).toBeNull();
  });

  it("nhồi quá trần cache không làm sai kết quả", () => {
    const now = new Date("2026-11-30T17:30:00.000Z");
    const before = dayRangeInTimeZone(now, "Asia/Ho_Chi_Minh");
    expect(before.timeMin).toBe("2026-11-30T17:00:00Z");
    // Hỏi 200 múi giờ khác nhau, nhiều hơn trần cache, nên entry cũ bị xoá hết.
    for (const zone of Intl.supportedValuesOf("timeZone").slice(0, 200)) {
      expect(normalizeTimeZone(zone)).not.toBeNull();
    }
    expect(dayRangeInTimeZone(now, "Asia/Ho_Chi_Minh")).toEqual(before);
    expect(formatTimeInZone("2026-11-30T17:00:00.000Z", "Asia/Ho_Chi_Minh")).toBe("00:00");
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

  // Ba ca khó: múi giờ chuyển DST đúng lúc nửa đêm, và múi giờ lệch 30 / 45 phút.
  // America/New_York chuyển lúc 02:00 nên nửa đêm vẫn bình thường, không khoá được các ca này.

  it("nửa đêm không tồn tại (Asia/Beirut 29/03): ngày bắt đầu lúc 01:00 địa phương", () => {
    // 00:00 → 01:00 lúc 2026-03-28T22:00Z, nên 00:00 ngày 29/03 không hề xảy ra.
    const range = dayRangeInTimeZone(new Date("2026-03-29T10:00:00.000Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2026-03-28T22:00:00Z", timeMax: "2026-03-29T21:00:00Z" });
    expect(windowHours(range)).toBe(23);
    // now đúng mốc đầu ngày (= mốc nhảy giờ) vẫn ra cùng cửa sổ.
    expect(dayRangeInTimeZone(new Date("2026-03-28T22:00:00.000Z"), "Asia/Beirut")).toEqual(range);
  });

  it("nửa đêm không tồn tại (Africa/Cairo 24/04): ngày bắt đầu lúc 01:00 địa phương", () => {
    const range = dayRangeInTimeZone(new Date("2026-04-24T10:00:00.000Z"), "Africa/Cairo");
    expect(range).toEqual({ timeMin: "2026-04-23T22:00:00Z", timeMax: "2026-04-24T21:00:00Z" });
    expect(windowHours(range)).toBe(23);
  });

  it("nửa đêm không tồn tại: ngày hôm trước vẫn kết thúc đúng mốc nhảy giờ", () => {
    // Một phần nghìn giây trước mốc nhảy vẫn là 23:59:59.999 ngày 28/03.
    const range = dayRangeInTimeZone(new Date("2026-03-28T21:59:59.999Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2026-03-27T22:00:00Z", timeMax: "2026-03-28T22:00:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("nửa đêm lặp hai lần (America/Havana 01/11): lấy mốc sớm nhất", () => {
    // 01:00 → 00:00 lúc 2026-11-01T05:00Z, nên 00:00 ngày 01/11 xảy ra hai lần (04:00Z và 05:00Z).
    const range = dayRangeInTimeZone(new Date("2026-11-01T17:00:00.000Z"), "America/Havana");
    expect(range).toEqual({ timeMin: "2026-11-01T04:00:00Z", timeMax: "2026-11-02T05:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("nửa đêm lặp hai lần (Atlantic/Azores 25/10): lấy mốc sớm nhất", () => {
    const range = dayRangeInTimeZone(new Date("2026-10-25T13:00:00.000Z"), "Atlantic/Azores");
    expect(range).toEqual({ timeMin: "2026-10-25T00:00:00Z", timeMax: "2026-10-26T01:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("lùi giờ đúng 24:00 (Asia/Beirut 24/10): ngày dài 25 h", () => {
    // 2026-10-24T21:00Z: 23:59 → 23:00 cùng ngày, hai mốc nửa đêm vẫn bình thường.
    const range = dayRangeInTimeZone(new Date("2026-10-24T09:00:00.000Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2026-10-23T21:00:00Z", timeMax: "2026-10-24T22:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("lùi giờ đúng 24:00 (America/Santiago 04/04): ngày dài 25 h", () => {
    const range = dayRangeInTimeZone(new Date("2026-04-04T15:00:00.000Z"), "America/Santiago");
    expect(range).toEqual({ timeMin: "2026-04-04T03:00:00Z", timeMax: "2026-04-05T04:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("múi giờ lệch 45 phút (Asia/Kathmandu +05:45)", () => {
    const range = dayRangeInTimeZone(new Date("2026-05-05T06:15:00.000Z"), "Asia/Kathmandu");
    expect(range).toEqual({ timeMin: "2026-05-04T18:15:00Z", timeMax: "2026-05-05T18:15:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("múi giờ lệch 45 phút (Australia/Eucla +08:45)", () => {
    const range = dayRangeInTimeZone(new Date("2026-05-05T03:15:00.000Z"), "Australia/Eucla");
    expect(range).toEqual({ timeMin: "2026-05-04T15:15:00Z", timeMax: "2026-05-05T15:15:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("Pacific/Chatham (+12:45 / +13:45) hai ngày chuyển giờ", () => {
    const summer = dayRangeInTimeZone(new Date("2026-09-26T23:15:00.000Z"), "Pacific/Chatham");
    expect(summer).toEqual({ timeMin: "2026-09-26T11:15:00Z", timeMax: "2026-09-27T10:15:00Z" });
    expect(windowHours(summer)).toBe(23);
    const winter = dayRangeInTimeZone(new Date("2026-04-04T23:15:00.000Z"), "Pacific/Chatham");
    expect(winter).toEqual({ timeMin: "2026-04-04T10:15:00Z", timeMax: "2026-04-05T11:15:00Z" });
    expect(windowHours(winter)).toBe(25);
  });

  it("Australia/Lord_Howe nhảy 30 phút: ngày 23,5 h và 24,5 h", () => {
    const summer = dayRangeInTimeZone(new Date("2026-10-04T01:00:00.000Z"), "Australia/Lord_Howe");
    expect(summer).toEqual({ timeMin: "2026-10-03T13:30:00Z", timeMax: "2026-10-04T13:00:00Z" });
    expect(windowHours(summer)).toBe(23.5);
    const winter = dayRangeInTimeZone(new Date("2026-04-05T01:00:00.000Z"), "Australia/Lord_Howe");
    expect(winter).toEqual({ timeMin: "2026-04-04T13:00:00Z", timeMax: "2026-04-05T13:30:00Z" });
    expect(windowHours(winter)).toBe(24.5);
  });

  it("biến thể hoa thường của cùng một múi giờ cho cùng cửa sổ", () => {
    const now = new Date("2026-11-30T17:30:00.000Z");
    const expected = dayRangeInTimeZone(now, "Asia/Ho_Chi_Minh");
    expect(dayRangeInTimeZone(now, "asia/ho_chi_minh")).toEqual(expected);
    expect(dayRangeInTimeZone(now, "ASIA/HO_CHI_MINH")).toEqual(expected);
    expect(dayRangeInTimeZone(now, "aSiA/hO_cHi_MiNh")).toEqual(expected);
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

  it("biến thể hoa thường của cùng một múi giờ cho cùng giờ", () => {
    const iso = "2026-11-30T10:30:00.000Z";
    expect(formatTimeInZone(iso, "asia/ho_chi_minh")).toBe("17:30");
    expect(formatTimeInZone(iso, "ASIA/HO_CHI_MINH")).toBe("17:30");
    expect(formatTimeInZone(iso, "us/pacific")).toBe("02:30");
  });

  it("múi giờ lệch 45 phút và ngày nhảy giờ lúc nửa đêm", () => {
    expect(formatTimeInZone("2026-05-05T06:15:00.000Z", "Asia/Kathmandu")).toBe("12:00");
    // Mốc đầu ngày 29/03 ở Beirut là 01:00 vì 00:00 không tồn tại.
    expect(formatTimeInZone("2026-03-28T22:00:00.000Z", "Asia/Beirut")).toBe("01:00");
    expect(formatTimeInZone("2026-03-28T21:59:00.000Z", "Asia/Beirut")).toBe("23:59");
  });
});
