import { describe, expect, it } from "vitest";
import { TASK_QUERY_PARAM as DOMAIN_TASK_QUERY_PARAM } from "@/modules/search/services/search-entries";
import { TASK_QUERY_PARAM, parseTaskParam, selectedTaskId } from "./task-param";

/** Dữ liệu đang hiển thị: chỉ cần `id`, đúng như `TasksView` truyền vào. */
const TASKS = [{ id: "t1" }, { id: "t10" }, { id: "t2" }];

describe("TASK_QUERY_PARAM", () => {
  // Một nguồn duy nhất: tên tham số do `modules/search/services/search-entries.ts` quyết (nó dựng href
  // `/tasks?task=<id>` cho hộp thoại tìm kiếm). Viết lại chuỗi "task" ở đây là bug im lặng —
  // đổi một bên thì hộp thoại mở URL mà trang không đọc.
  it("là đúng hằng của modules/search/services/search-entries", () => {
    expect(TASK_QUERY_PARAM).toBe(DOMAIN_TASK_QUERY_PARAM);
  });
});

describe("parseTaskParam", () => {
  it.each<[label: string, values: string[]]>([
    ["mảng rỗng (không có tham số)", []],
    ["chuỗi rỗng", [""]],
    ["chỉ khoảng trắng", ["   "]],
  ])("%s → null", (_label, values) => {
    expect(parseTaskParam(values)).toBeNull();
  });

  it("một giá trị hợp lệ → trả nguyên văn", () => {
    expect(parseTaskParam(["t1"])).toBe("t1");
  });

  it("cắt khoảng trắng hai đầu", () => {
    expect(parseTaskParam(["  t1  "])).toBe("t1");
  });

  // Cùng luật "một tham số gửi lặp là yêu cầu không rõ ràng" mà các API route và
  // `parseDocKindParam` đang áp dụng: không đoán giá trị nào là ý người dùng.
  it("gửi lặp hai giá trị → null", () => {
    expect(parseTaskParam(["t1", "t2"])).toBeNull();
  });

  it("gửi lặp ba giá trị → null", () => {
    expect(parseTaskParam(["t1", "t1", "t1"])).toBeNull();
  });

  it("gửi lặp mà một giá trị rỗng → null", () => {
    expect(parseTaskParam(["", "t1"])).toBeNull();
  });

  // Validate độ dài / định dạng id là việc của server (Zod ở API route). Ở đây id lạ chỉ
  // đơn giản là không khớp dữ liệu đang hiển thị → `selectedTaskId` trả null.
  it("id dài hơn 64 ký tự vẫn trả nguyên", () => {
    const long = "t".repeat(200);
    expect(parseTaskParam([long])).toBe(long);
  });

  it("id có ký tự lạ vẫn trả nguyên (không tự validate định dạng)", () => {
    expect(parseTaskParam(["../../etc/passwd"])).toBe("../../etc/passwd");
  });

  it("không sửa mảng đầu vào", () => {
    const values = ["  t1  "];
    parseTaskParam(values);
    expect(values).toEqual(["  t1  "]);
  });
});

describe("selectedTaskId", () => {
  it("param null → null", () => {
    expect(selectedTaskId(null, TASKS)).toBeNull();
  });

  it("id không có trong dữ liệu đang hiển thị → null", () => {
    expect(selectedTaskId("t99", TASKS)).toBeNull();
  });

  it("id có thật → chính id đó", () => {
    expect(selectedTaskId("t1", TASKS)).toBe("t1");
  });

  it("danh sách rỗng → null", () => {
    expect(selectedTaskId("t1", [])).toBeNull();
  });

  // So khớp chính xác, không phải startsWith / includes.
  it('"t1" không khớp sai với "t10"', () => {
    expect(selectedTaskId("t1", [{ id: "t10" }])).toBeNull();
  });

  it('"t10" không khớp sai với "t1"', () => {
    expect(selectedTaskId("t10", [{ id: "t1" }])).toBeNull();
  });

  it("chuỗi rỗng → null dù dữ liệu có phần tử", () => {
    expect(selectedTaskId("", TASKS)).toBeNull();
  });
});
