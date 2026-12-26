import { describe, expect, it } from "vitest";

import { normalizeTimeZone } from "@/shared/utils/dates/time-zone";

describe("múi giờ của bộ test (jsdom)", () => {
  it("chạy theo Asia/Tokyo, không theo múi giờ của máy", () => {
    expect(process.env.TZ).toBe("Asia/Tokyo");
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      normalizeTimeZone("Asia/Tokyo"),
    );
    expect(new Date(Date.UTC(2024, 0, 15)).getTimezoneOffset()).toBe(-540);
  });
});
