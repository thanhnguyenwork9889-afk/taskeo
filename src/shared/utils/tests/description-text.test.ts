import { describe, expect, it } from "vitest";
import { descriptionToText } from "../description-text";

describe("descriptionToText", () => {
  it.each([
    ["chữ thuần cũ", "Dòng một\nDòng hai", "Dòng một Dòng hai"],
    ["nhấn mạnh", "**đậm** *nghiêng* ~~gạch~~ `mã`", "đậm nghiêng gạch mã"],
    ["tiêu đề, trích dẫn", "## Mục tiêu\n\n> trích", "Mục tiêu trích"],
    ["danh sách lồng", "- a\n  1. b\n- [x] xong", "a b xong"],
    ["link và ảnh", "Xem [tài liệu](https://a.vn/x) ![hình](/api/files/images/abc) nhé", "Xem tài liệu nhé"],
    ["link có ngoặc", "[x](<https://a.vn/b_(c)>)", "x"],
    ["khối code, đường kẻ, đoạn trống", "```js\nlet a\n```\n\n---\n\n\\\n\nhết", "let a hết"],
    ["ký tự đã thoát", "2\\*3 \\[x\\] \\# a\\_b", "2*3 [x] # a_b"],
    ["phép nhân trong chữ cũ", "5 * 6 * 7, #tag, -5 độ", "5 * 6 * 7, #tag, -5 độ"],
    ["dấu sao trong câu lệnh cũ", "SELECT *, count(*) from t", "SELECT *, count(*) from t"],
    ["chữ nghiêng có dấu câu ở mép", "*Tuy nhiên,* sau *.env* và *gọi (*", "Tuy nhiên, sau .env và gọi ("],
    ["dấu sao trong code", "`*.log*` và `a\\*b`", "*.log* và a\\*b"],
    ["khối code trong trích dẫn", "> ```js\n> - a\n> ```", "- a"],
    ["link in nghiêng mở đầu bằng dấu câu", "*[, xem thêm](https://a.vn/x)* *[)](https://a.vn/x)*", ", xem thêm )"],
    ["đường dẫn Windows cũ", "\\\\server\\share \\.", "\\\\server\\share \\."],
    ["code có dấu \\ không làm hỏng ký tự đã thoát", "2\\*3 `\\d+`", "2*3 \\d+"],
    ["rỗng", "", ""],
  ])("%s", (_name, markdown, expected) => {
    expect(descriptionToText(markdown)).toBe(expected);
  });

  it.each(["[", "*a ", "![", "- ", "`", "> ", "\\`", "` `` ``` ", "\\"])("không chậm với chuỗi lặp %j", (part) => {
    const started = performance.now();
    descriptionToText(part.repeat(10_000 / part.length));
    expect(performance.now() - started).toBeLessThan(200);
  });
});
