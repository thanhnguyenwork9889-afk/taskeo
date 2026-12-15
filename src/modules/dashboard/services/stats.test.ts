import { describe, expect, it } from "vitest";
import { COMPLETION_HISTORY_DAYS, completionsByDay, completionWindowStart } from "./stats";

// Ghim bất biến mà thẻ "Hoạt động của tôi" dựa vào: `completionWindowStart` phải trả đúng ngày đầu
// cửa sổ mà `completionsByDay` vẽ. Thẻ dùng chính hàm này để biết trần hoạt động có cắt mất đầu
// cửa sổ hay không, nên hai bên lệch nhau là cảnh báo sai mà không có gì báo.

const TODAY = "2026-12-01";

describe("cửa sổ của completionsByDay", () => {
  it("completionWindowStart trả đúng ngày đầu cửa sổ, cửa sổ gồm cả hôm nay", () => {
    const history = completionsByDay([], [], TODAY, COMPLETION_HISTORY_DAYS);
    expect(history).toHaveLength(COMPLETION_HISTORY_DAYS);
    expect(history[0].date).toBe(completionWindowStart(TODAY));
    expect(history[history.length - 1].date).toBe(TODAY);
  });

  it("ngày đầu cửa sổ 7 ngày tính từ 2026-12-01 là 2026-11-25", () => {
    expect(completionWindowStart(TODAY)).toBe("2026-11-25");
    expect(COMPLETION_HISTORY_DAYS).toBe(7);
  });

  it("đổi số ngày thì cửa sổ và ngày đầu đi cùng nhau", () => {
    const history = completionsByDay([], [], TODAY, 14);
    expect(history).toHaveLength(14);
    expect(history[0].date).toBe(completionWindowStart(TODAY, 14));
    expect(completionWindowStart(TODAY, 14)).toBe("2026-11-18");
  });
});
