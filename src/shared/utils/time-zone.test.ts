import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  dayInTimeZone,
  dayRangeInTimeZone,
  deviceTimeZone,
  formatTimeInZone,
  isSupportedTimeZone,
  normalizeTimeZone,
  rangeInTimeZone,
  startOfDayInTimeZone,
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
    const range = dayRangeInTimeZone(new Date("2024-01-20T03:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2024-01-19T05:00:00Z", timeMax: "2024-01-20T05:00:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("ngày chuyển sang giờ mùa hè chỉ dài 23 h", () => {
    const range = dayRangeInTimeZone(new Date("2024-03-10T12:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2024-03-10T05:00:00Z", timeMax: "2024-03-11T04:00:00Z" });
    expect(windowHours(range)).toBe(23);
  });

  it("ngày quay lại giờ mùa đông dài 25 h", () => {
    const range = dayRangeInTimeZone(new Date("2024-11-03T12:00:00.000Z"), "America/New_York");
    expect(range).toEqual({ timeMin: "2024-11-03T04:00:00Z", timeMax: "2024-11-04T05:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  // Ba ca khó: múi giờ chuyển DST đúng lúc nửa đêm, và múi giờ lệch 30 / 45 phút.
  // America/New_York chuyển lúc 02:00 nên nửa đêm vẫn bình thường, không khoá được các ca này.

  it("nửa đêm không tồn tại (Asia/Beirut 31/03/2024): ngày bắt đầu lúc 01:00 địa phương", () => {
    // 00:00 → 01:00 lúc 2024-03-30T22:00Z, nên 00:00 ngày 31/03 không hề xảy ra.
    const range = dayRangeInTimeZone(new Date("2024-03-31T10:00:00.000Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2024-03-30T22:00:00Z", timeMax: "2024-03-31T21:00:00Z" });
    expect(windowHours(range)).toBe(23);
    // Canh: đầu ngày là mốc nhảy giờ, tức 00:00 đúng là không tồn tại.
    expect(formatTimeInZone(range.timeMin, "Asia/Beirut")).toBe("01:00");
    // now đúng mốc đầu ngày (= mốc nhảy giờ) vẫn ra cùng cửa sổ.
    expect(dayRangeInTimeZone(new Date("2024-03-30T22:00:00.000Z"), "Asia/Beirut")).toEqual(range);
  });

  it("nửa đêm không tồn tại (Africa/Cairo 26/04/2024): ngày bắt đầu lúc 01:00 địa phương", () => {
    const range = dayRangeInTimeZone(new Date("2024-04-26T10:00:00.000Z"), "Africa/Cairo");
    expect(range).toEqual({ timeMin: "2024-04-25T22:00:00Z", timeMax: "2024-04-26T21:00:00Z" });
    expect(windowHours(range)).toBe(23);
    // Canh: đầu ngày là mốc nhảy giờ, tức 00:00 đúng là không tồn tại.
    expect(formatTimeInZone(range.timeMin, "Africa/Cairo")).toBe("01:00");
  });

  it("nửa đêm không tồn tại: ngày hôm trước vẫn kết thúc đúng mốc nhảy giờ", () => {
    // Một phần nghìn giây trước mốc nhảy vẫn là 23:59:59.999 ngày 30/03.
    const range = dayRangeInTimeZone(new Date("2024-03-30T21:59:59.999Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2024-03-29T22:00:00Z", timeMax: "2024-03-30T22:00:00Z" });
    expect(windowHours(range)).toBe(24);
  });

  it("nửa đêm lặp hai lần (America/Havana 03/11/2024): lấy mốc sớm nhất", () => {
    // 01:00 → 00:00 lúc 2024-11-03T05:00Z, nên 00:00 ngày 03/11 xảy ra hai lần (04:00Z và 05:00Z).
    const range = dayRangeInTimeZone(new Date("2024-11-03T17:00:00.000Z"), "America/Havana");
    expect(range).toEqual({ timeMin: "2024-11-03T04:00:00Z", timeMax: "2024-11-04T05:00:00Z" });
    expect(windowHours(range)).toBe(25);
    // Canh: một giờ sau vẫn là 00:00, tức nửa đêm đúng là lặp hai lần.
    expect(formatTimeInZone(range.timeMin, "America/Havana")).toBe("00:00");
    const repeated = new Date(Date.parse(range.timeMin) + HOUR).toISOString();
    expect(formatTimeInZone(repeated, "America/Havana")).toBe("00:00");
  });

  it("nửa đêm lặp hai lần (Atlantic/Azores 27/10/2024): lấy mốc sớm nhất", () => {
    const range = dayRangeInTimeZone(new Date("2024-10-27T13:00:00.000Z"), "Atlantic/Azores");
    expect(range).toEqual({ timeMin: "2024-10-27T00:00:00Z", timeMax: "2024-10-28T01:00:00Z" });
    expect(windowHours(range)).toBe(25);
    // Canh: một giờ sau vẫn là 00:00, tức nửa đêm đúng là lặp hai lần.
    expect(formatTimeInZone(range.timeMin, "Atlantic/Azores")).toBe("00:00");
    const repeated = new Date(Date.parse(range.timeMin) + HOUR).toISOString();
    expect(formatTimeInZone(repeated, "Atlantic/Azores")).toBe("00:00");
  });

  it("lùi giờ đúng 24:00 (Asia/Beirut 26/10/2024): ngày dài 25 h", () => {
    // 2024-10-26T21:00Z: 23:59 → 23:00 cùng ngày, hai mốc nửa đêm vẫn bình thường.
    const range = dayRangeInTimeZone(new Date("2024-10-26T09:00:00.000Z"), "Asia/Beirut");
    expect(range).toEqual({ timeMin: "2024-10-25T21:00:00Z", timeMax: "2024-10-26T22:00:00Z" });
    expect(windowHours(range)).toBe(25);
  });

  it("lùi giờ đúng 24:00 (America/Santiago 06/04/2024): ngày dài 25 h", () => {
    const range = dayRangeInTimeZone(new Date("2024-04-06T15:00:00.000Z"), "America/Santiago");
    expect(range).toEqual({ timeMin: "2024-04-06T03:00:00Z", timeMax: "2024-04-07T04:00:00Z" });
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
    const summer = dayRangeInTimeZone(new Date("2024-09-28T23:15:00.000Z"), "Pacific/Chatham");
    expect(summer).toEqual({ timeMin: "2024-09-28T11:15:00Z", timeMax: "2024-09-29T10:15:00Z" });
    expect(windowHours(summer)).toBe(23);
    const winter = dayRangeInTimeZone(new Date("2024-04-06T23:15:00.000Z"), "Pacific/Chatham");
    expect(winter).toEqual({ timeMin: "2024-04-06T10:15:00Z", timeMax: "2024-04-07T11:15:00Z" });
    expect(windowHours(winter)).toBe(25);
  });

  it("Australia/Lord_Howe nhảy 30 phút: ngày 23,5 h và 24,5 h", () => {
    const summer = dayRangeInTimeZone(new Date("2024-10-06T01:00:00.000Z"), "Australia/Lord_Howe");
    expect(summer).toEqual({ timeMin: "2024-10-05T13:30:00Z", timeMax: "2024-10-06T13:00:00Z" });
    expect(windowHours(summer)).toBe(23.5);
    const winter = dayRangeInTimeZone(new Date("2024-04-07T01:00:00.000Z"), "Australia/Lord_Howe");
    expect(winter).toEqual({ timeMin: "2024-04-06T13:00:00Z", timeMax: "2024-04-07T13:30:00Z" });
    expect(windowHours(winter)).toBe(24.5);
  });

  it("Antarctica/Troll nhảy 2 giờ: ngày 22 h và 26 h", () => {
    const spring = dayRangeInTimeZone(new Date("2024-03-31T12:00:00.000Z"), "Antarctica/Troll");
    expect(spring).toEqual({ timeMin: "2024-03-31T00:00:00Z", timeMax: "2024-03-31T22:00:00Z" });
    expect(windowHours(spring)).toBe(22);
    const autumn = dayRangeInTimeZone(new Date("2024-10-27T12:00:00.000Z"), "Antarctica/Troll");
    expect(autumn).toEqual({ timeMin: "2024-10-26T22:00:00Z", timeMax: "2024-10-28T00:00:00Z" });
    expect(windowHours(autumn)).toBe(26);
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
    const iso = "2024-11-30T10:30:00.000Z";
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
    const iso = "2024-11-30T10:30:00.000Z";
    expect(formatTimeInZone(iso, "asia/ho_chi_minh")).toBe("17:30");
    expect(formatTimeInZone(iso, "ASIA/HO_CHI_MINH")).toBe("17:30");
    expect(formatTimeInZone(iso, "us/pacific")).toBe("02:30");
  });

  it("múi giờ lệch 45 phút và ngày nhảy giờ lúc nửa đêm", () => {
    expect(formatTimeInZone("2026-05-05T06:15:00.000Z", "Asia/Kathmandu")).toBe("12:00");
    // Mốc đầu ngày 31/03/2024 ở Beirut là 01:00 vì 00:00 không tồn tại.
    expect(formatTimeInZone("2024-03-30T22:00:00.000Z", "Asia/Beirut")).toBe("01:00");
    expect(formatTimeInZone("2024-03-30T21:59:00.000Z", "Asia/Beirut")).toBe("23:59");
  });
});

/** +n ngày lịch cho YYYY-MM-DD, tính bằng `Date.UTC` nên không phụ thuộc TZ của máy chạy test. */
function addUtcDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Các ngày lịch từ `from` tới `to` (inclusive hai đầu). */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to; date = addUtcDays(date, 1)) days.push(date);
  return days;
}

describe("rangeInTimeZone", () => {
  // Cửa sổ một ngày phải trùng khít hợp đồng T020 của `dayRangeInTimeZone`, vì hàm đó giờ
  // chỉ là ca đặc biệt của hàm này.
  it("cửa sổ một ngày trùng khít dayRangeInTimeZone (nhiều múi giờ)", () => {
    const now = new Date("2025-05-07T06:00:00.000Z");
    for (const zone of [
      "UTC",
      "Asia/Ho_Chi_Minh",
      "America/New_York",
      "Australia/Lord_Howe",
      "Asia/Kathmandu",
    ]) {
      expect(dayInTimeZone(now.toISOString(), zone)).toBe("2025-05-07");
      expect(rangeInTimeZone("2025-05-07", "2025-05-07", zone)).toEqual(dayRangeInTimeZone(now, zone));
    }
  });

  it("ghim cửa sổ một ngày ở từng múi giờ", () => {
    expect(rangeInTimeZone("2025-05-07", "2025-05-07", "UTC")).toEqual({
      timeMin: "2025-05-07T00:00:00Z",
      timeMax: "2025-05-08T00:00:00Z",
    });
    expect(rangeInTimeZone("2025-05-07", "2025-05-07", "Asia/Ho_Chi_Minh")).toEqual({
      timeMin: "2025-05-06T17:00:00Z",
      timeMax: "2025-05-07T17:00:00Z",
    });
    expect(rangeInTimeZone("2025-05-07", "2025-05-07", "America/New_York")).toEqual({
      timeMin: "2025-05-07T04:00:00Z",
      timeMax: "2025-05-08T04:00:00Z",
    });
    expect(rangeInTimeZone("2025-05-07", "2025-05-07", "Australia/Lord_Howe")).toEqual({
      timeMin: "2025-05-06T13:30:00Z",
      timeMax: "2025-05-07T13:30:00Z",
    });
    expect(rangeInTimeZone("2025-05-07", "2025-05-07", "Asia/Kathmandu")).toEqual({
      timeMin: "2025-05-06T18:15:00Z",
      timeMax: "2025-05-07T18:15:00Z",
    });
  });

  it("cửa sổ một ngày trùng khít dayRangeInTimeZone cả ở ngày chuyển DST", () => {
    const beirut = new Date("2025-03-30T10:00:00.000Z");
    expect(rangeInTimeZone("2025-03-30", "2025-03-30", "Asia/Beirut")).toEqual(
      dayRangeInTimeZone(beirut, "Asia/Beirut"),
    );
    expect(rangeInTimeZone("2025-03-30", "2025-03-30", "Asia/Beirut")).toEqual({
      timeMin: "2025-03-29T22:00:00Z",
      timeMax: "2025-03-30T21:00:00Z",
    });
    const havana = new Date("2025-11-02T17:00:00.000Z");
    expect(rangeInTimeZone("2025-11-02", "2025-11-02", "America/Havana")).toEqual(
      dayRangeInTimeZone(havana, "America/Havana"),
    );
    expect(rangeInTimeZone("2025-11-02", "2025-11-02", "America/Havana")).toEqual({
      timeMin: "2025-11-02T04:00:00Z",
      timeMax: "2025-11-03T05:00:00Z",
    });
  });

  it("cửa sổ 7 ngày không có mốc DST dài đúng 168 h", () => {
    const utc = rangeInTimeZone("2025-05-05", "2025-05-11", "UTC");
    expect(utc).toEqual({ timeMin: "2025-05-05T00:00:00Z", timeMax: "2025-05-12T00:00:00Z" });
    expect(windowHours(utc)).toBe(168);

    const saigon = rangeInTimeZone("2025-05-05", "2025-05-11", "Asia/Ho_Chi_Minh");
    expect(saigon).toEqual({ timeMin: "2025-05-04T17:00:00Z", timeMax: "2025-05-11T17:00:00Z" });
    expect(windowHours(saigon)).toBe(168);

    const newYork = rangeInTimeZone("2025-05-05", "2025-05-11", "America/New_York");
    expect(newYork).toEqual({ timeMin: "2025-05-05T04:00:00Z", timeMax: "2025-05-12T04:00:00Z" });
    expect(windowHours(newYork)).toBe(168);
  });

  it("cửa sổ 42 ngày không có mốc DST dài đúng 1008 h", () => {
    const utc = rangeInTimeZone("2025-04-28", "2025-06-08", "UTC");
    expect(utc).toEqual({ timeMin: "2025-04-28T00:00:00Z", timeMax: "2025-06-09T00:00:00Z" });
    expect(windowHours(utc)).toBe(1008);

    const saigon = rangeInTimeZone("2025-04-28", "2025-06-08", "Asia/Ho_Chi_Minh");
    expect(saigon).toEqual({ timeMin: "2025-04-27T17:00:00Z", timeMax: "2025-06-08T17:00:00Z" });
    expect(windowHours(saigon)).toBe(1008);

    const newYork = rangeInTimeZone("2025-04-28", "2025-06-08", "America/New_York");
    expect(newYork).toEqual({ timeMin: "2025-04-28T04:00:00Z", timeMax: "2025-06-09T04:00:00Z" });
    expect(windowHours(newYork)).toBe(1008);
  });

  it("cửa sổ 42 ngày chứa mốc DST lệch đúng ±1 h so với 1008 h", () => {
    // Lưới tháng 11/2025 ở New York: 02/11 dài 25 h (chuyển lúc 02:00, nửa đêm bình thường).
    const newYork = rangeInTimeZone("2025-10-27", "2025-12-07", "America/New_York");
    expect(newYork).toEqual({ timeMin: "2025-10-27T04:00:00Z", timeMax: "2025-12-08T05:00:00Z" });
    expect(windowHours(newYork)).toBe(1009);

    // Lưới tháng 3/2025 ở Beirut: 30/03 dài 23 h và nửa đêm hôm đó KHÔNG tồn tại.
    const beirut = rangeInTimeZone("2025-02-24", "2025-04-06", "Asia/Beirut");
    expect(beirut).toEqual({ timeMin: "2025-02-23T22:00:00Z", timeMax: "2025-04-06T21:00:00Z" });
    expect(windowHours(beirut)).toBe(1007);
  });

  // Ca khó nhất, chính là lỗi R1 của T020: múi giờ nhảy giờ ĐÚNG 00:00. Cửa sổ 7 / 42 ngày
  // không bằng n×24 h nên cả hai đầu đều phải đi qua `instantForWallClock`.
  it("nửa đêm không tồn tại ở ĐẦU cửa sổ (Asia/Beirut 30/03, Africa/Cairo 25/04)", () => {
    const beirut = rangeInTimeZone("2025-03-30", "2025-04-05", "Asia/Beirut");
    expect(beirut).toEqual({ timeMin: "2025-03-29T22:00:00Z", timeMax: "2025-04-05T21:00:00Z" });
    expect(windowHours(beirut)).toBe(167);

    const cairo = rangeInTimeZone("2025-04-25", "2025-05-01", "Africa/Cairo");
    expect(cairo).toEqual({ timeMin: "2025-04-24T22:00:00Z", timeMax: "2025-05-01T21:00:00Z" });
    expect(windowHours(cairo)).toBe(167);
  });

  it("nửa đêm không tồn tại ở CUỐI cửa sổ (Asia/Beirut 30/03, Africa/Cairo 25/04)", () => {
    const beirut = rangeInTimeZone("2025-03-24", "2025-03-30", "Asia/Beirut");
    expect(beirut).toEqual({ timeMin: "2025-03-23T22:00:00Z", timeMax: "2025-03-30T21:00:00Z" });
    expect(windowHours(beirut)).toBe(167);

    const cairo = rangeInTimeZone("2025-04-19", "2025-04-25", "Africa/Cairo");
    expect(cairo).toEqual({ timeMin: "2025-04-18T22:00:00Z", timeMax: "2025-04-25T21:00:00Z" });
    expect(windowHours(cairo)).toBe(167);
  });

  it("nửa đêm lặp hai lần ở ĐẦU cửa sổ (America/Havana 02/11, Atlantic/Azores 26/10)", () => {
    const havana = rangeInTimeZone("2025-11-02", "2025-11-08", "America/Havana");
    expect(havana).toEqual({ timeMin: "2025-11-02T04:00:00Z", timeMax: "2025-11-09T05:00:00Z" });
    expect(windowHours(havana)).toBe(169);

    const azores = rangeInTimeZone("2025-10-26", "2025-11-01", "Atlantic/Azores");
    expect(azores).toEqual({ timeMin: "2025-10-26T00:00:00Z", timeMax: "2025-11-02T01:00:00Z" });
    expect(windowHours(azores)).toBe(169);
  });

  it("nửa đêm lặp hai lần ở CUỐI cửa sổ (America/Havana 02/11, Atlantic/Azores 26/10)", () => {
    const havana = rangeInTimeZone("2025-10-27", "2025-11-02", "America/Havana");
    expect(havana).toEqual({ timeMin: "2025-10-27T04:00:00Z", timeMax: "2025-11-03T05:00:00Z" });
    expect(windowHours(havana)).toBe(169);

    const azores = rangeInTimeZone("2025-10-20", "2025-10-26", "Atlantic/Azores");
    expect(azores).toEqual({ timeMin: "2025-10-20T00:00:00Z", timeMax: "2025-10-27T01:00:00Z" });
    expect(windowHours(azores)).toBe(169);
  });

  it("nhảy 30 phút (Australia/Lord_Howe) lệch đúng ±30 ph ở cả hai đầu cửa sổ", () => {
    const start = rangeInTimeZone("2025-10-05", "2025-10-11", "Australia/Lord_Howe");
    expect(start).toEqual({ timeMin: "2025-10-04T13:30:00Z", timeMax: "2025-10-11T13:00:00Z" });
    expect(windowHours(start)).toBe(167.5);

    const end = rangeInTimeZone("2025-03-31", "2025-04-06", "Australia/Lord_Howe");
    expect(end).toEqual({ timeMin: "2025-03-30T13:00:00Z", timeMax: "2025-04-06T13:30:00Z" });
    expect(windowHours(end)).toBe(168.5);
  });

  // Bất biến chống hồi quy: cửa sổ dài bằng đúng tổng các cửa sổ một ngày trong khoảng, kể cả
  // khi có mốc DST ở giữa — tức không chỗ nào giả định ngày dài 24 h.
  it("cửa sổ dài bằng tổng các cửa sổ một ngày trong khoảng", () => {
    const windows: Array<[string, string, string]> = [
      ["2025-02-24", "2025-04-06", "Asia/Beirut"],
      ["2025-10-20", "2025-11-09", "America/Havana"],
      ["2025-09-29", "2025-11-09", "Australia/Lord_Howe"],
      ["2025-12-29", "2026-01-04", "Asia/Ho_Chi_Minh"],
    ];
    for (const [from, to, zone] of windows) {
      const range = rangeInTimeZone(from, to, zone);
      expect(range.timeMin).toBe(rangeInTimeZone(from, from, zone).timeMin);
      expect(range.timeMax).toBe(rangeInTimeZone(to, to, zone).timeMax);
      const dayHours = daysBetween(from, to).reduce(
        (sum, day) => sum + windowHours(rangeInTimeZone(day, day, zone)),
        0,
      );
      expect(windowHours(range)).toBe(dayHours);
    }
  });

  it("vượt biên tháng và năm", () => {
    expect(rangeInTimeZone("2025-12-29", "2026-01-04", "Asia/Ho_Chi_Minh")).toEqual({
      timeMin: "2025-12-28T17:00:00Z",
      timeMax: "2026-01-04T17:00:00Z",
    });
    expect(rangeInTimeZone("2024-02-26", "2024-03-03", "UTC")).toEqual({
      timeMin: "2024-02-26T00:00:00Z",
      timeMax: "2024-03-04T00:00:00Z",
    });
  });

  it("to trước from thì coi như to = from: cửa sổ một ngày", () => {
    const oneDay = rangeInTimeZone("2025-05-07", "2025-05-07", "Asia/Ho_Chi_Minh");
    expect(rangeInTimeZone("2025-05-07", "2025-05-06", "Asia/Ho_Chi_Minh")).toEqual(oneDay);
    expect(rangeInTimeZone("2025-05-07", "2024-01-01", "Asia/Ho_Chi_Minh")).toEqual(oneDay);
    expect(windowHours(rangeInTimeZone("2025-05-07", "2025-05-06", "Asia/Ho_Chi_Minh"))).toBe(24);
    // Không ném, và cũng không trả cửa sổ âm.
    expect(windowHours(rangeInTimeZone("2025-03-30", "2025-03-01", "Asia/Beirut"))).toBe(23);
  });

  it("múi giờ không dùng được thì tính theo mặc định", () => {
    const expected = rangeInTimeZone("2025-05-05", "2025-05-11", DEFAULT_TIME_ZONE);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "Mars/Olympus")).toEqual(expected);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "")).toEqual(expected);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "A".repeat(100))).toEqual(expected);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "Asia/Ho Chi Minh")).toEqual(expected);
  });

  it("biến thể hoa thường của cùng một múi giờ cho cùng cửa sổ", () => {
    const expected = rangeInTimeZone("2025-05-05", "2025-05-11", "Asia/Ho_Chi_Minh");
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "asia/ho_chi_minh")).toEqual(expected);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", "ASIA/HO_CHI_MINH")).toEqual(expected);
  });

  it("trả RFC3339 UTC không có millisecond", () => {
    const range = rangeInTimeZone("2025-05-05", "2025-06-15", "Asia/Kathmandu");
    expect(range.timeMin).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(range.timeMax).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it("ngày không đúng dạng YYYY-MM-DD không làm hàm ném", () => {
    const oneDay = rangeInTimeZone("2025-05-07", "2025-05-07", "UTC");
    expect(rangeInTimeZone("2025-05-07", "hôm nay", "UTC")).toEqual(oneDay);
    expect(rangeInTimeZone("", "2025-05-07", "UTC")).toEqual(oneDay);
    expect(() => rangeInTimeZone("", "", "UTC")).not.toThrow();
    expect(rangeInTimeZone("", "", "UTC")).toEqual({
      timeMin: "1970-01-01T00:00:00Z",
      timeMax: "1970-01-02T00:00:00Z",
    });
  });
});

describe("startOfDayInTimeZone", () => {
  it("ghim mốc bắt đầu ngày ở từng múi giờ", () => {
    expect(startOfDayInTimeZone("2025-05-07", "UTC")).toBe("2025-05-07T00:00:00Z");
    expect(startOfDayInTimeZone("2025-05-07", "Asia/Ho_Chi_Minh")).toBe("2025-05-06T17:00:00Z");
    expect(startOfDayInTimeZone("2025-05-07", "America/New_York")).toBe("2025-05-07T04:00:00Z");
    expect(startOfDayInTimeZone("2025-05-07", "Asia/Kathmandu")).toBe("2025-05-06T18:15:00Z");
    expect(startOfDayInTimeZone("2025-05-07", "Australia/Lord_Howe")).toBe("2025-05-06T13:30:00Z");
  });

  it("zone nhảy giờ đúng 00:00: ngày bắt đầu ở mốc nhảy, không phải ở 00:00 không tồn tại", () => {
    // Asia/Beirut 30/03/2025: 00:00 không có thật, ngày bắt đầu lúc 01:00 địa phương = 22:00Z hôm trước.
    expect(startOfDayInTimeZone("2025-03-30", "Asia/Beirut")).toBe("2025-03-29T22:00:00Z");
    // Africa/Cairo 25/04/2025 và Atlantic/Azores 30/03/2025 cũng nhảy đúng nửa đêm.
    expect(startOfDayInTimeZone("2025-04-25", "Africa/Cairo")).toBe("2025-04-24T22:00:00Z");
    expect(startOfDayInTimeZone("2025-03-30", "Atlantic/Azores")).toBe("2025-03-30T01:00:00Z");
  });

  it("zone có nửa đêm lặp hai lần: lấy lần xảy ra đầu tiên", () => {
    // America/Havana 02/11/2025: 00:00 có hai lần (04:00Z rồi 05:00Z); ngày bắt đầu ở lần đầu.
    expect(startOfDayInTimeZone("2025-11-02", "America/Havana")).toBe("2025-11-02T04:00:00Z");
  });

  it("trùng khít timeMin của rangeInTimeZone ở mọi zone × ngày thử", () => {
    const zones = [
      "UTC",
      "Asia/Ho_Chi_Minh",
      "America/New_York",
      "Asia/Beirut",
      "America/Havana",
      "Africa/Cairo",
      "Atlantic/Azores",
      "Australia/Lord_Howe",
    ];
    const dates = ["2025-03-29", "2025-03-30", "2025-04-25", "2025-10-25", "2025-11-01", "2025-11-02"];
    for (const zone of zones) {
      for (const date of dates) {
        expect(startOfDayInTimeZone(date, zone)).toBe(rangeInTimeZone(date, date, zone).timeMin);
      }
    }
  });

  it("thành phần ngày ngoài phạm vi được quy về ngày thật", () => {
    expect(startOfDayInTimeZone("2025-02-30", "UTC")).toBe("2025-03-02T00:00:00Z");
  });

  it("ngày không đúng dạng YYYY-MM-DD → null", () => {
    for (const date of ["", "   ", "hôm nay", "2025-5-7", "07/05/2025", "2025-05-07T00:00:00Z"]) {
      expect(startOfDayInTimeZone(date, "UTC")).toBeNull();
    }
  });

  it("múi giờ không dùng được → null, không im lặng về mặc định", () => {
    for (const zone of ["", "Mars/Olympus", "Asia/Ho Chi Minh", "A".repeat(100)]) {
      expect(startOfDayInTimeZone("2025-05-07", zone)).toBeNull();
    }
  });

  it("trả RFC3339 UTC không có millisecond", () => {
    expect(startOfDayInTimeZone("2025-05-07", "Asia/Kathmandu")).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,
    );
  });
});

describe("dayInTimeZone", () => {
  it("cắt ngày theo UTC+7 chứ không theo UTC", () => {
    // 17:30Z ngày 07/05 đã là 00:30 ngày 08/05 ở Việt Nam.
    expect(dayInTimeZone("2025-05-07T17:30:00.000Z", "Asia/Ho_Chi_Minh")).toBe("2025-05-08");
    expect(dayInTimeZone("2025-05-07T17:30:00.000Z", "UTC")).toBe("2025-05-07");
  });

  it("biên 00:00 và 23:59 của múi giờ", () => {
    expect(dayInTimeZone("2025-05-07T17:00:00.000Z", "Asia/Ho_Chi_Minh")).toBe("2025-05-08");
    expect(dayInTimeZone("2025-05-07T16:59:59.999Z", "Asia/Ho_Chi_Minh")).toBe("2025-05-07");
    expect(dayInTimeZone("2025-05-07T00:00:00.000Z", "UTC")).toBe("2025-05-07");
    expect(dayInTimeZone("2025-05-07T23:59:59.999Z", "UTC")).toBe("2025-05-07");
  });

  it("cùng một mốc ra hai ngày khác nhau ở hai múi giờ", () => {
    const iso = "2025-05-07T02:00:00.000Z";
    expect(dayInTimeZone(iso, "UTC")).toBe("2025-05-07");
    expect(dayInTimeZone(iso, "America/New_York")).toBe("2025-05-06");
    expect(dayInTimeZone(iso, "Asia/Ho_Chi_Minh")).toBe("2025-05-07");
  });

  it("đệm 0 cho tháng và ngày một chữ số", () => {
    expect(dayInTimeZone("2025-01-05T05:00:00.000Z", "UTC")).toBe("2025-01-05");
    expect(dayInTimeZone("2025-12-31T23:30:00.000Z", "UTC")).toBe("2025-12-31");
  });

  it("nhận mọi dạng ISO mà Date.parse đọc được", () => {
    expect(dayInTimeZone("2025-05-07T02:00:00+07:00", "Asia/Ho_Chi_Minh")).toBe("2025-05-07");
    expect(dayInTimeZone("2025-05-07", "UTC")).toBe("2025-05-07");
  });

  it("ngày đầu tiên sau mốc nhảy giờ lúc nửa đêm", () => {
    // 2025-03-29T22:00Z là 01:00 ngày 30/03 ở Beirut (00:00 không tồn tại).
    expect(dayInTimeZone("2025-03-29T22:00:00.000Z", "Asia/Beirut")).toBe("2025-03-30");
    expect(dayInTimeZone("2025-03-29T21:59:59.999Z", "Asia/Beirut")).toBe("2025-03-29");
  });

  it("ISO không đọc được trả null", () => {
    expect(dayInTimeZone("", "UTC")).toBeNull();
    expect(dayInTimeZone("hôm nay", "UTC")).toBeNull();
    expect(dayInTimeZone("2025-13-45T99:99:99Z", "UTC")).toBeNull();
  });

  it("múi giờ không dùng được trả null", () => {
    expect(dayInTimeZone("2025-05-07T02:00:00.000Z", "Mars/Olympus")).toBeNull();
    expect(dayInTimeZone("2025-05-07T02:00:00.000Z", "")).toBeNull();
    expect(dayInTimeZone("2025-05-07T02:00:00.000Z", "A".repeat(100))).toBeNull();
  });
});

describe("deviceTimeZone", () => {
  it("trả tên múi giờ runtime hiểu được", () => {
    const zone = deviceTimeZone();
    expect(typeof zone).toBe("string");
    expect(zone.trim()).toBe(zone);
    expect(isSupportedTimeZone(zone)).toBe(true);
  });

  it("dùng được ngay làm tham số cho các hàm múi giờ", () => {
    const zone = deviceTimeZone();
    expect(dayInTimeZone("2025-05-07T02:00:00.000Z", zone)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rangeInTimeZone("2025-05-05", "2025-05-11", zone).timeMin).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,
    );
  });
});
