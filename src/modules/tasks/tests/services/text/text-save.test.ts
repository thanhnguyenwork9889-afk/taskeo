import { describe, expect, it } from "vitest";
import { isRetryableSaveFailure } from "../../../services/text/text-save";

describe("isRetryableSaveFailure", () => {
  it.each([[undefined], [0], [200], [302], [401], [429], [500], [503]])("status %s → giữ chữ, cho thử lại", (status) => {
    expect(isRetryableSaveFailure({ status })).toBe(true);
  });

  it.each([[400], [403], [404], [409]])("status %s → server từ chối, không thử lại", (status) => {
    expect(isRetryableSaveFailure({ status })).toBe(false);
  });
});
