import { describe, expect, it } from "vitest";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import {
  moveSelection,
  pickSearchError,
  searchDialogState,
  searchDocsGroupState,
  searchErrorInfo,
  type SearchDialogStateInput,
  type SearchDocsGroupInput,
  type SearchQueryState,
  type SearchQueryStates,
} from "./search-state";
import { API_READ_TIMEOUT_MESSAGE, API_TIMEOUT_CODE } from "@/shared/constants/timeouts";

const SUCCESS: SearchQueryState = { enabled: true, status: "success", error: null, hasData: true };
const PENDING: SearchQueryState = { enabled: true, status: "pending", error: null, hasData: false };
/** Query bị cổng `searchQueryGates` tắt (demo, hộp thoại chưa mở, chưa kết nối Drive). */
/** Đã có dữ liệu nhưng đang refetch nền (T129 F2). */
const REFETCHING: SearchQueryState = { enabled: true, status: "success", error: null, hasData: true, fetching: true };
const OFF: SearchQueryState = { enabled: false, status: "pending", error: null, hasData: false };

function errored(error: unknown, hasData = false): SearchQueryState {
  return { enabled: true, status: "error", error, hasData };
}

function queries(override: Partial<SearchQueryStates> = {}): SearchQueryStates {
  return { task: SUCCESS, project: SUCCESS, space: SUCCESS, doc: SUCCESS, ...override };
}

const BASE: SearchDialogStateInput = { query: "họp", queries: queries(), resultCount: 2 };

const NETWORK = new TypeError("Failed to fetch");
const SERVER = new ApiEnvelopeError("Máy chủ lỗi", 500);
const EXPIRED = new ApiEnvelopeError("Chưa đăng nhập", 401);
const NOT_CONNECTED = new ApiEnvelopeError("Chưa kết nối Drive", 403, DRIVE_NOT_CONNECTED_CODE);

describe("searchDialogState", () => {
  it.each<[string, Partial<SearchDialogStateInput>, ReturnType<typeof searchDialogState>]>([
    [
      "từ khoá rỗng → idle dù cả bốn query đang pending",
      { query: "", queries: queries({ task: PENDING, project: PENDING, space: PENDING, doc: PENDING }), resultCount: 0 },
      "idle",
    ],
    [
      "từ khoá chỉ khoảng trắng → idle dù đang pending",
      { query: "   \t\n ", queries: queries({ task: PENDING, project: PENDING, space: PENDING, doc: PENDING }), resultCount: 0 },
      "idle",
    ],
    ["từ khoá rỗng dù mọi query đều lỗi → vẫn idle", { query: "", queries: queries({ task: errored(SERVER) }), resultCount: 0 }, "idle"],
    [
      "đang tải, chưa có dữ liệu nào",
      { queries: queries({ task: PENDING, project: PENDING, space: PENDING, doc: PENDING }), resultCount: 0 },
      "loading",
    ],
    ["một query còn pending, các query khác xong mà chưa khớp gì", { queries: queries({ doc: PENDING }), resultCount: 0 }, "loading"],
    [
      "mọi query đang bật đều lỗi và không có dữ liệu nào",
      {
        queries: queries({ task: errored(SERVER), project: errored(NETWORK), space: errored(SERVER), doc: errored(NETWORK) }),
        resultCount: 0,
      },
      "error",
    ],
    [
      "ba query bật đều lỗi, query Drive bị tắt → vẫn error",
      { queries: queries({ task: errored(SERVER), project: errored(SERVER), space: errored(SERVER), doc: OFF }), resultCount: 0 },
      "error",
    ],
    [
      "mọi query lỗi nhưng còn dữ liệu cũ (refetch nền) → giữ results",
      {
        queries: queries({
          task: errored(SERVER, true),
          project: errored(SERVER, true),
          space: errored(SERVER, true),
          doc: errored(SERVER, true),
        }),
        resultCount: 3,
      },
      "results",
    ],
    ["refetch nền của một query lỗi, dữ liệu cũ còn đó → results", { queries: queries({ project: errored(NETWORK, true) }) }, "results"],
    ["mọi query success mà 0 kết quả → empty", { resultCount: 0 }, "empty"],
    ["demo: không query nào bật, có kết quả từ store → results", { queries: { task: OFF, project: OFF, space: OFF, doc: OFF } }, "results"],
    [
      "demo: không query nào bật, store không khớp gì → empty",
      { queries: { task: OFF, project: OFF, space: OFF, doc: OFF }, resultCount: 0 },
      "empty",
    ],
    ["mọi query xong, có kết quả → results", {}, "results"],
  ])("%s", (_label, override, expected) => {
    expect(searchDialogState({ ...BASE, ...override })).toBe(expected);
  });

  // Ca quan trọng nhất của quyết định D5: một nguồn hỏng **không** được xoá sạch cả hộp thoại.
  it("một query lỗi mà query khác có dữ liệu → vẫn results", () => {
    const input: SearchDialogStateInput = {
      query: "họp",
      queries: queries({ project: errored(SERVER) }),
      resultCount: 4,
    };
    expect(searchDialogState(input)).toBe("results");
  });

  it("query lỗi chưa có dữ liệu, query khác đang tải → loading chứ không error", () => {
    const input: SearchDialogStateInput = {
      query: "họp",
      queries: queries({ task: errored(SERVER), project: PENDING, space: PENDING, doc: PENDING }),
      resultCount: 0,
    };
    expect(searchDialogState(input)).toBe("loading");
  });

  it("refetch nền chưa khớp gì → loading, không nói 'không có kết quả' (T129 F2)", () => {
    const input = { ...BASE, queries: queries({ doc: REFETCHING }), resultCount: 0 };
    expect(searchDialogState(input)).toBe("loading");
  });

  it("refetch nền nhưng đã có kết quả → results; refetch xong → empty", () => {
    expect(searchDialogState({ ...BASE, queries: queries({ doc: REFETCHING }), resultCount: 2 })).toBe("results");
    expect(searchDialogState({ ...BASE, queries: queries(), resultCount: 0 })).toBe("empty");
  });

  it("query tắt đang fetching không tính vào trạng thái chờ", () => {
    const off = { ...OFF, fetching: true };
    expect(searchDialogState({ ...BASE, queries: queries({ doc: off }), resultCount: 0 })).toBe("empty");
  });

  it("một nguồn đã có dữ liệu nhưng nguồn khác còn tải, chưa khớp gì → loading, không nói 'không có kết quả' sớm", () => {
    const input: SearchDialogStateInput = {
      query: "họp",
      queries: queries({ doc: PENDING }),
      resultCount: 0,
    };
    expect(searchDialogState(input)).toBe("loading");
  });
});

const DOCS_BASE: SearchDocsGroupInput = { isDemo: false, driveConnected: true, status: "success", error: null };

describe("searchDocsGroupState", () => {
  it.each<[string, Partial<SearchDocsGroupInput>, ReturnType<typeof searchDocsGroupState>]>([
    ["demo → ready", { isDemo: true }, "ready"],
    ["demo thắng mọi thứ, kể cả chưa kết nối và đang lỗi", { isDemo: true, driveConnected: false, status: "error", error: SERVER }, "ready"],
    ["chưa kết nối Drive → connect", { driveConnected: false }, "connect"],
    ["chưa kết nối Drive dù đang tải → connect", { driveConnected: false, status: "pending" }, "connect"],
    ["chưa kết nối Drive mà có lỗi → vẫn connect, không bao giờ error", { driveConnected: false, status: "error", error: SERVER }, "connect"],
    ["403 drive_not_connected giữa phiên → connect", { status: "error", error: NOT_CONNECTED }, "connect"],
    ["403 không có code → error", { status: "error", error: new ApiEnvelopeError("x", 403) }, "error"],
    ["code đúng nhưng status khác 403 → error", { status: "error", error: new ApiEnvelopeError("x", 400, DRIVE_NOT_CONNECTED_CODE) }, "error"],
    ["lỗi 500 → error", { status: "error", error: new ApiEnvelopeError("Máy chủ lỗi", 500) }, "error"],
    ["lỗi mạng → error", { status: "error", error: NETWORK }, "error"],
    ["đang tải → loading", { status: "pending" }, "loading"],
    ["xong → ready", {}, "ready"],
  ])("%s", (_label, override, expected) => {
    expect(searchDocsGroupState({ ...DOCS_BASE, ...override })).toBe(expected);
  });
});

describe("pickSearchError", () => {
  it("ưu tiên 401 dù nó nằm ở query thứ ba", () => {
    const picked = pickSearchError(queries({ task: errored(NETWORK), project: errored(SERVER), space: errored(EXPIRED) }));
    expect(picked).toBe(EXPIRED);
  });

  it("ưu tiên 401 khi nó nằm ở query cuối (Tài liệu)", () => {
    const picked = pickSearchError(queries({ task: errored(SERVER), doc: errored(EXPIRED) }));
    expect(picked).toBe(EXPIRED);
  });

  it("không có 401 → lấy lỗi theo thứ tự nhóm (task trước project)", () => {
    const taskError = new ApiEnvelopeError("Tasks hỏng", 500);
    const picked = pickSearchError(queries({ task: errored(taskError), project: errored(SERVER) }));
    expect(picked).toBe(taskError);
  });

  it("lỗi ở nhóm sau khi các nhóm trước đều tốt", () => {
    expect(pickSearchError(queries({ space: errored(NETWORK) }))).toBe(NETWORK);
  });

  it("không có lỗi nào → undefined", () => {
    expect(pickSearchError(queries())).toBeUndefined();
  });

  it("query bị tắt mà còn giữ lỗi cũ → bỏ qua", () => {
    expect(pickSearchError(queries({ doc: { enabled: false, status: "error", error: SERVER, hasData: false } }))).toBeUndefined();
  });

  it("query đã success mà object lỗi còn sót → bỏ qua", () => {
    expect(pickSearchError(queries({ task: { enabled: true, status: "success", error: SERVER, hasData: true } }))).toBeUndefined();
  });

  // 403 `drive_not_connected` là lời mời kết nối (xem `searchDocsGroupState`), không phải lỗi để
  // hiện trong khối lỗi chung của hộp thoại.
  it("403 drive_not_connected không bao giờ được đem ra hiển thị", () => {
    expect(pickSearchError(queries({ doc: errored(NOT_CONNECTED) }))).toBeUndefined();
    expect(pickSearchError(queries({ task: errored(SERVER), doc: errored(NOT_CONNECTED) }))).toBe(SERVER);
  });

  it("lỗi là null / undefined → coi như không có lỗi", () => {
    expect(pickSearchError(queries({ task: errored(null), project: errored(undefined) }))).toBeUndefined();
  });
});

describe("searchErrorInfo", () => {
  it("401 → báo hết phiên, không cho thử lại", () => {
    const info = searchErrorInfo(EXPIRED);
    expect(info.canRetry).toBe(false);
    expect(info.message).toBe("Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.");
  });

  it.each([400, 403, 404, 422])("4xx khác (%i) → thông điệp của API, không cho thử lại", (status) => {
    expect(searchErrorInfo(new ApiEnvelopeError("Tham số không hợp lệ", status))).toMatchObject({
      canRetry: false,
      message: "Tham số không hợp lệ",
    });
  });

  it.each(["", "   "])("4xx với message rỗng (%j) → câu mặc định, vẫn không cho thử lại", (message) => {
    const info = searchErrorInfo(new ApiEnvelopeError(message, 400));
    expect(info.canRetry).toBe(false);
    expect(info.message.trim().length).toBeGreaterThan(0);
  });

  it.each<[string, unknown]>([
    ["500", new ApiEnvelopeError("Máy chủ lỗi", 500)],
    ["503", new ApiEnvelopeError("", 503)],
    ["lỗi mạng", NETWORK],
    ["lỗi lạ", { nope: true }],
    ["null", null],
  ])("%s → câu chung, cho thử lại", (_label, error) => {
    const info = searchErrorInfo(error);
    expect(info.canRetry).toBe(true);
    expect(info.message).toMatch(/thử lại/);
  });

  it("phản hồi 2xx sai hình dạng → câu riêng, vẫn cho thử lại", () => {
    const info = searchErrorInfo(new ApiEnvelopeError("Phản hồi từ máy chủ không hợp lệ", 200));
    expect(info.canRetry).toBe(true);
    expect(info.message).toMatch(/định dạng/);
  });
});

describe("moveSelection", () => {
  it.each<[number, number, number, number]>([
    [-1, 0, 1, -1],
    [0, 0, 1, -1],
    [3, 0, -1, -1],
    [-1, 5, 1, 0],
    [-1, 5, -1, 4],
    [0, 5, 1, 1],
    [3, 5, 1, 4],
    [4, 5, 1, 0],
    [0, 5, -1, 4],
    [1, 5, -1, 0],
    [2, 1, 1, 0],
    [0, 1, 1, 0],
    [0, 1, -1, 0],
    [9, 3, 0, 2],
    [9, 3, -1, 1],
    [-7, 3, 1, 0],
    [0, 3, 5, 2],
    [0, 3, -5, 1],
    [1, 3, 300, 1],
  ])("moveSelection(%i, %i, %i) → %i", (index, count, delta, expected) => {
    expect(moveSelection(index, count, delta)).toBe(expected);
  });

  it("count = 0 → -1 (không có gì để chọn)", () => {
    expect(moveSelection(2, 0, 1)).toBe(-1);
  });

  it("ở phần tử cuối bấm xuống → cuộn về đầu", () => {
    expect(moveSelection(7, 8, 1)).toBe(0);
  });

  it("ở phần tử đầu bấm lên → cuộn về cuối", () => {
    expect(moveSelection(0, 8, -1)).toBe(7);
  });

  it("chỉ số ngoài biên vì danh sách vừa ngắn lại → kẹp về chỉ số hợp lệ", () => {
    for (const delta of [-1, 0, 1]) {
      const next = moveSelection(42, 4, delta);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(4);
    }
  });

  it("đầu vào không phải số nguyên không ném và vẫn trả chỉ số hợp lệ", () => {
    expect(moveSelection(Number.NaN, 3, 1)).toBe(0);
    expect(moveSelection(1, 3, Number.NaN)).toBe(1);
    expect(moveSelection(1, Number.NaN, 1)).toBe(-1);
    expect(moveSelection(1, Number.POSITIVE_INFINITY, 1)).toBe(-1);
  });
});

describe("searchErrorInfo · quá hạn (T066)", () => {
  it("quá hạn → nói máy chủ phản hồi quá lâu, thử lại được, không báo sai định dạng", () => {
    const info = searchErrorInfo(new ApiEnvelopeError(API_READ_TIMEOUT_MESSAGE, 0, API_TIMEOUT_CODE));
    expect(info).toEqual({ message: "Máy chủ phản hồi quá lâu. Hãy thử lại sau giây lát.", canRetry: true });
  });
});
