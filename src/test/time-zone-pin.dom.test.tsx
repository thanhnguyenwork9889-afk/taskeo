// `vitest.config.mts` ghim TZ cho cả bộ test (T064); test này giữ việc ghim đó ở project `jsdom`.
import { describe, expect, it } from "vitest";

import { normalizeTimeZone } from "@/shared/utils/time-zone";

describe("múi giờ của bộ test (jsdom)", () => {
  it("chạy theo Asia/Ho_Chi_Minh, không theo múi giờ của máy", () => {
    expect(process.env.TZ).toBe("Asia/Ho_Chi_Minh");
    // ICU trả bí danh `Asia/Saigon` nên so qua tên đã chuẩn hoá, không so chuỗi.
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      normalizeTimeZone("Asia/Ho_Chi_Minh"),
    );
    expect(new Date(Date.UTC(2024, 0, 15)).getTimezoneOffset()).toBe(-420);
  });
});
