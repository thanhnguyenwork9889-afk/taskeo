import { describe, expect, it } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { PickerLoadError } from "@/modules/docs/services/google-picker";
import {
  ALREADY_ATTACHED_CODE,
  DRIVE_NOT_CONNECTED_CODE,
  INVALID_TARGET_CODE,
  PICKER_NOT_CONFIGURED_CODE,
} from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK, TOO_MANY_FILES_CODE } from "@/modules/tasks/services/task-files";
import { RATE_LIMITED_CODE } from "@/shared/constants/limits";
import type { DriveFileItem } from "@/shared/types/types";
import {
  canListSpaceDriveFiles,
  canPickTaskFile,
  linkableDriveFiles,
  missingTargetIds,
  taskFileAttachState,
  taskFileErrorMessage,
  taskFileOpenErrorMessage,
  taskFilesListState,
  type TaskFileAttachInput,
  type TaskFileErrorContext,
  type TaskFilesListInput,
} from "./task-files-state";

const TECHNICAL = /\b\d{3}\b|code|error|_/;

describe("taskFilesListState", () => {
  const BASE: TaskFilesListInput = { status: "success", hasData: true, count: 2 };

  it.each<[string, Partial<TaskFilesListInput>, ReturnType<typeof taskFilesListState>]>([
    ["đang tải lần đầu", { status: "pending", hasData: false, count: 0 }, "loading"],
    ["lỗi khi chưa có dữ liệu", { status: "error", hasData: false, count: 0 }, "error"],
    ["refetch nền lỗi, còn dữ liệu có file → giữ danh sách", { status: "error", count: 2 }, "list"],
    ["refetch nền lỗi, dữ liệu cũ rỗng → giữ rỗng", { status: "error", count: 0 }, "empty"],
    ["xong, rỗng", { count: 0 }, "empty"],
    ["xong, có file", { count: 2 }, "list"],
  ])("%s", (_label, override, expected) => {
    expect(taskFilesListState({ ...BASE, ...override })).toBe(expected);
  });
});

describe("taskFileAttachState", () => {
  const BASE: TaskFileAttachInput = { driveConnected: true, spaceId: "s1", pending: false };

  it.each<[string, Partial<TaskFileAttachInput>, ReturnType<typeof taskFileAttachState>]>([
    ["chưa kết nối thắng mọi thứ", { driveConnected: false, spaceId: null, pending: true }, "connect"],
    ["chưa kết nối, có không gian", { driveConnected: false }, "connect"],
    ["đang gửi thắng không có không gian", { spaceId: null, pending: true }, "busy"],
    ["đang gửi, có không gian", { pending: true }, "busy"],
    ["không có không gian", { spaceId: null }, "no_space"],
    ["sẵn sàng", {}, "ready"],
  ])("%s", (_label, override, expected) => {
    expect(taskFileAttachState({ ...BASE, ...override })).toBe(expected);
  });

  it("chỉ ready / no_space mở được Picker", () => {
    expect(canPickTaskFile("ready")).toBe(true);
    expect(canPickTaskFile("no_space")).toBe(true);
    expect(canPickTaskFile("busy")).toBe(false);
    expect(canPickTaskFile("connect")).toBe(false);
  });

  it.each<[string, Pick<TaskFileAttachInput, "driveConnected" | "spaceId">, boolean]>([
    ["đã kết nối, có không gian", { driveConnected: true, spaceId: "s1" }, true],
    ["không có không gian", { driveConnected: true, spaceId: null }, false],
    ["chưa kết nối", { driveConnected: false, spaceId: "s1" }, false],
  ])("canListSpaceDriveFiles: %s", (_label, input, expected) => {
    expect(canListSpaceDriveFiles(input)).toBe(expected);
  });
});

describe("linkableDriveFiles", () => {
  function file(overrides: Partial<DriveFileItem>): DriveFileItem {
    return {
      id: "x",
      name: "Tệp",
      kind: "doc",
      url: null,
      modifiedAt: "2026-12-08T08:00:00.000Z",
      spaceId: "s1",
      projectId: null,
      spaceName: "Không gian",
      projectName: null,
      shortcut: false,
      ...overrides,
    };
  }

  const plain = file({ id: "f1", url: "https://docs.google.com/document/d/f1/edit" });
  const other = file({ id: "f2" });
  const shortcutKnown = file({ id: "sc1", shortcut: true, url: "https://docs.google.com/spreadsheets/d/target0001/edit" });
  const shortcutUnknown = file({ id: "sc2", shortcut: true, url: null });

  it("bỏ file thường đã gắn theo id, giữ thứ tự phần còn lại", () => {
    expect(linkableDriveFiles([plain, other], ["f1"])).toEqual([other]);
  });

  it("bỏ lối tắt theo id đích suy được từ url, không theo id lối tắt", () => {
    expect(linkableDriveFiles([shortcutKnown, other], ["target0001"])).toEqual([other]);
    expect(linkableDriveFiles([shortcutKnown], ["sc1"])).toEqual([shortcutKnown]);
  });

  it("lối tắt không suy được id đích vẫn được liệt kê", () => {
    expect(linkableDriveFiles([shortcutUnknown], ["sc2", "target0001"])).toEqual([shortcutUnknown]);
  });

  it("nhận Iterable bất kỳ (Set) và chưa gắn gì → giữ hết", () => {
    expect(linkableDriveFiles([plain, other], new Set(["f2"]))).toEqual([plain]);
    expect(linkableDriveFiles([plain, other], [])).toEqual([plain, other]);
  });

  it("bỏ lối tắt có file gốc đã bị xoá (targetMissing), kể cả chưa gắn; targetMissing false vẫn giữ", () => {
    const broken = { ...shortcutKnown, id: "sc3", targetMissing: true };
    const healthy = { ...shortcutUnknown, targetMissing: false };
    expect(linkableDriveFiles([plain, broken, healthy], [])).toEqual([plain, healthy]);
  });

  it("danh sách rỗng → rỗng", () => {
    expect(linkableDriveFiles([], ["f1"])).toEqual([]);
  });

  it("không mutate input, trả mảng mới", () => {
    const files = [plain, other];
    const ids = ["f1"];
    const result = linkableDriveFiles(files, ids);
    expect(files).toEqual([plain, other]);
    expect(ids).toEqual(["f1"]);
    expect(linkableDriveFiles(files, [])).not.toBe(files);
    expect(result).not.toBe(files);
  });
});

describe("taskFileErrorMessage", () => {
  const err = (status: number, code?: string) => new ApiEnvelopeError("Thông điệp kỹ thuật", status, code);

  it("201 nhưng phản hồi sai hình dạng khi gắn → nói đã gắn, không báo \"không gắn được\" (T079 R7)", () => {
    const malformed = err(201);
    const message = taskFileErrorMessage(malformed, { op: "attach" });
    expect(message).toMatch(/đã được gắn/);
    expect(message).toMatch(/tải lại/);
    expect(message).not.toMatch(/Không gắn được/);
  });

  it("2xx sai hình dạng ở thao tác khác vẫn dùng câu chung của thao tác", () => {
    expect(taskFileErrorMessage(err(200), { op: "detach" })).toMatch(/Không bỏ gắn được/);
    expect(taskFileErrorMessage(err(200), { op: "load" })).toMatch(/Không tải được/);
  });

  const CASES: [string, unknown, TaskFileErrorContext][] = [
    ["409 đã gắn, có tên", err(409, ALREADY_ATTACHED_CODE), { op: "attach", fileName: "Kế hoạch" }],
    ["409 đã gắn, không tên", err(409, ALREADY_ATTACHED_CODE), { op: "attach" }],
    ["409 quá nhiều file", err(409, TOO_MANY_FILES_CODE), { op: "attach" }],
    ["403 chưa kết nối Drive", err(403, DRIVE_NOT_CONNECTED_CODE), { op: "attach" }],
    ["429 thao tác quá nhanh", err(429, RATE_LIMITED_CODE), { op: "attach" }],
    ["404 công việc", err(404), { op: "attach" }],
    ["404 file không hợp lệ", err(404, INVALID_TARGET_CODE), { op: "attach" }],
    ["404 khi bỏ gắn", err(404), { op: "detach" }],
    ["502 Drive lỗi", err(502), { op: "attach" }],
    ["503", err(503), { op: "attach" }],
    ["503 Picker chưa cấu hình", err(503, PICKER_NOT_CONFIGURED_CODE), { op: "attach" }],
    ["401 hết phiên", err(401), { op: "attach" }],
    ["quá hạn", err(0, API_TIMEOUT_CODE), { op: "attach" }],
    ["quá hạn khi bỏ gắn", err(0, API_TIMEOUT_CODE), { op: "detach" }],
    ["quá hạn khi tải", err(0, API_TIMEOUT_CODE), { op: "load" }],
    ["Picker không tải được", new PickerLoadError(), { op: "attach" }],
    ["lỗi khác khi tải", new TypeError("Failed to fetch"), { op: "load" }],
    ["lỗi khác khi gắn", new TypeError("Failed to fetch"), { op: "attach" }],
    ["lỗi khác khi bỏ gắn", new TypeError("Failed to fetch"), { op: "detach" }],
  ];

  it("mỗi ca một câu riêng", () => {
    const messages = CASES.map(([, error, context]) => taskFileErrorMessage(error, context));
    expect(new Set(messages).size).toBe(CASES.length);
  });

  it.each(CASES)("%s: không lộ chữ kỹ thuật, không lộ message gốc", (_label, error, context) => {
    const message = taskFileErrorMessage(error, context);
    expect(message.trim()).not.toBe("");
    expect(message).not.toMatch(TECHNICAL);
    expect(message).not.toContain("Thông điệp kỹ thuật");
  });

  it("409 đã gắn có tên → nhắc tên file (cắt khoảng trắng); tên trắng → câu không tên", () => {
    expect(taskFileErrorMessage(err(409, ALREADY_ATTACHED_CODE), { op: "attach", fileName: "  Kế hoạch  " })).toContain(
      "“Kế hoạch”",
    );
    expect(taskFileErrorMessage(err(409, ALREADY_ATTACHED_CODE), { op: "attach", fileName: "   " })).toBe(
      taskFileErrorMessage(err(409, ALREADY_ATTACHED_CODE), { op: "attach" }),
    );
  });

  it("429 → thử lại sau ít giây, với mọi thao tác, kể cả không có code", () => {
    for (const op of ["load", "attach", "detach"] as const) {
      expect(taskFileErrorMessage(err(429, RATE_LIMITED_CODE), { op })).toBe(
        "Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây.",
      );
    }
    expect(taskFileErrorMessage(err(429), { op: "attach" })).toContain("thử lại sau ít giây");
  });

  it("409 quá nhiều file nhắc giới hạn", () => {
    expect(taskFileErrorMessage(err(409, TOO_MANY_FILES_CODE), { op: "attach" })).toContain(`${MAX_FILES_PER_TASK} file`);
  });

  it("404 công việc: tải và gắn cùng câu", () => {
    expect(taskFileErrorMessage(err(404), { op: "load" })).toBe(taskFileErrorMessage(err(404), { op: "attach" }));
  });

  it("404 khi bỏ gắn không phụ thuộc code", () => {
    expect(taskFileErrorMessage(err(404, INVALID_TARGET_CODE), { op: "detach" })).toBe(
      taskFileErrorMessage(err(404), { op: "detach" }),
    );
  });

  it("502 và quá hạn khi gắn nhắc file có thể đã gắn", () => {
    expect(taskFileErrorMessage(err(502), { op: "attach" })).toMatch(/có thể đã được gắn/);
    expect(taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "attach" })).toMatch(/có thể đã được gắn/);
  });

  it("quá hạn khi bỏ gắn: không nói có thể đã gắn, nói danh sách đang được tải lại (T066)", () => {
    const message = taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "detach" });
    expect(message).not.toMatch(/đã được gắn/);
    expect(message).toMatch(/có thể đã được bỏ gắn/);
  });

  it("409 không có code → câu chung của thao tác", () => {
    expect(taskFileErrorMessage(err(409), { op: "attach" })).toBe(
      taskFileErrorMessage(new TypeError("x"), { op: "attach" }),
    );
  });

  it("status 0 không phải quá hạn → câu chung", () => {
    expect(taskFileErrorMessage(err(0), { op: "attach" })).toBe(taskFileErrorMessage(new Error("x"), { op: "attach" }));
  });

  it("quá hạn khi tải danh sách (T042): câu riêng, không nói gắn / bỏ gắn", () => {
    expect(taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "load" })).toBe(
      "Tải tài liệu liên kết quá lâu. Thử lại sau giây lát.",
    );
  });

  it("quá hạn khi gắn / bỏ gắn giữ câu cũ, khác câu quá hạn khi tải (T042)", () => {
    const loadTimeout = taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "load" });
    const attachTimeout = taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "attach" });
    const detachTimeout = taskFileErrorMessage(err(0, API_TIMEOUT_CODE), { op: "detach" });
    expect(attachTimeout).toBe("Gắn file quá lâu. File có thể đã được gắn — hãy xem lại danh sách tài liệu liên kết trước khi thử lại.");
    expect(detachTimeout).toBe("Bỏ gắn file quá lâu. File có thể đã được bỏ gắn — danh sách đang được tải lại.");
    expect(attachTimeout).not.toBe(loadTimeout);
    expect(detachTimeout).not.toBe(loadTimeout);
  });

  it("tải với status 0 không có code → câu chung khi tải (T042)", () => {
    expect(taskFileErrorMessage(err(0), { op: "load" })).toBe(
      "Không tải được tài liệu liên kết. Kiểm tra kết nối mạng rồi thử lại.",
    );
  });
});

describe("taskFileOpenErrorMessage", () => {
  it.each([
    ["quá hạn", new ApiEnvelopeError("x", 0, API_TIMEOUT_CODE)],
    ["502", new ApiEnvelopeError("x", 502)],
  ])("%s trước khi gửi: nói rõ chưa gắn gì", (_, error) => {
    expect(taskFileOpenErrorMessage(error)).toContain("Chưa có file nào được gắn");
  });

  it("lỗi khác: dùng câu của thao tác gắn", () => {
    const error = new ApiEnvelopeError("x", 500);
    expect(taskFileOpenErrorMessage(error)).toBe(taskFileErrorMessage(error, { op: "attach" }));
  });
});

describe("missingTargetIds (T083)", () => {
  const target = (n: number) => `target-file-id-0000${n}`;
  const shortcut = (id: string, targetId: string | null, targetMissing?: boolean): DriveFileItem => ({
    id,
    name: id,
    kind: "doc",
    url: targetId === null ? null : `https://docs.google.com/document/d/${targetId}/edit`,
    modifiedAt: "2026-12-01T00:00:00.000Z",
    spaceId: "s1",
    projectId: null,
    spaceName: "Không gian",
    projectName: null,
    shortcut: true,
    ...(targetMissing === undefined ? {} : { targetMissing }),
  });

  it("chỉ lấy id đích của lối tắt có targetMissing: true", () => {
    const files = [shortcut("sc-1", target(1), true), shortcut("sc-2", target(2), false), shortcut("sc-3", target(3))];
    expect([...missingTargetIds(files)]).toEqual([target(1)]);
  });

  it("lối tắt không suy được id đích bị bỏ; danh sách rỗng → tập rỗng; không sửa input", () => {
    const files = Object.freeze([shortcut("sc-1", null, true)]);
    expect(missingTargetIds(files).size).toBe(0);
    expect(missingTargetIds([]).size).toBe(0);
  });

  it("file thường (không phải lối tắt) có targetMissing vẫn tính theo id suy được từ url", () => {
    const regular: DriveFileItem = { ...shortcut("plain-0000001", target(4), true), shortcut: false };
    expect([...missingTargetIds([regular])]).toEqual([regular.id]);
  });
});
