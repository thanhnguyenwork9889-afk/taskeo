// `vitest.config.mts` ghim TZ cho cả bộ test (T064); test này giữ việc ghim đó ở project `jsdom`.
import { describe, expect, it } from "vitest";

import { normalizeTimeZone } from "@/shared/utils/time-zone";

describe("múi giờ của bộ test (jsdom)", () => {
  it("chạy theo Asia/Tokyo, không theo múi giờ của máy", () => {
    expect(process.env.TZ).toBe("Asia/Tokyo");
    // So qua tên đã chuẩn hoá vì ICU có thể trả bí danh.
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      normalizeTimeZone("Asia/Tokyo"),
    );
    expect(new Date(Date.UTC(2024, 0, 15)).getTimezoneOffset()).toBe(-540);
  });
});
