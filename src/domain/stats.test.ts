import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { COMPLETION_HISTORY_DAYS, completionsByDay } from "./stats";

// Chỉ ghim **một** bất biến của `completionsByDay`: vị trí ngày đầu cửa sổ. Thẻ "Hoạt động của tôi"
// dựng `windowStart` để cảnh báo trần hoạt động bằng đúng phép tính này, nên hai bên phải khớp.

const TODAY = "2026-12-01";

describe("completionsByDay", () => {
  it("ngày đầu cửa sổ là today - (COMPLETION_HISTORY_DAYS - 1), cửa sổ gồm cả hôm nay", () => {
    const history = completionsByDay([], [], TODAY, COMPLETION_HISTORY_DAYS);
    expect(history).toHaveLength(COMPLETION_HISTORY_DAYS);
    expect(history[0].date).toBe(addDays(TODAY, -(COMPLETION_HISTORY_DAYS - 1)));
    expect(history[history.length - 1].date).toBe(TODAY);
  });
});
