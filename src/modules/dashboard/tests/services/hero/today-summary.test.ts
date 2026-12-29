import { describe, expect, it } from "vitest";
import { heroDateLabel, todaySummary } from "../../../services/hero/today-summary";

describe("heroDateLabel", () => {
  it("thứ, ngày và tháng bằng tiếng Việt, không có năm", () => {
    expect(heroDateLabel(new Date(2026, 11, 29, 10))).toBe("Thứ Ba, 29 tháng 12");
  });
});

describe("todaySummary", () => {
  it("còn việc và còn lịch hẹn", () => {
    expect(todaySummary(3, 2)).toBe("Còn 3 việc cần xong và 2 lịch hẹn.");
  });

  it("còn việc; không có hoặc chưa biết lịch hẹn", () => {
    expect(todaySummary(1, 0)).toBe("Còn 1 việc cần xong.");
    expect(todaySummary(1, null)).toBe("Còn 1 việc cần xong.");
  });

  it("hết việc", () => {
    expect(todaySummary(0, 2)).toBe("Hết việc phải xong hôm nay. Còn 2 lịch hẹn.");
    expect(todaySummary(0, null)).toBe("Hết việc phải xong hôm nay.");
  });
});
