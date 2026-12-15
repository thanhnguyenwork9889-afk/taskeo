import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachTaskFileResponse, TaskFileItem, TaskFilesResponse } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  listTaskFiles: vi.fn(),
  attachTaskFile: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverTaskFilesModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { listTaskFiles: mocks.listTaskFiles, attachTaskFile: mocks.attachTaskFile };
});

vi.mock("@/modules/tasks/services/server/task-files", serverTaskFilesModule);

import { GET, POST } from "./route";

type RouteModule = typeof import("./route");

const DRIVE_FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";
const NOT_FOUND = "Không tìm thấy công việc";
const URL_BASE = "http://localhost/api/tasks/tk_1/files";

const FILE: TaskFileItem = {
  driveFileId: DRIVE_FILE_ID,
  name: "Kế hoạch",
  kind: "doc",
  url: `https://docs.google.com/document/d/${DRIVE_FILE_ID}/edit`,
  createdAt: "2026-12-02T08:00:00.000Z",
};

const VALID_BODY = { driveFileId: DRIVE_FILE_ID } as const;

function context(id = "tk_1") {
  return { params: Promise.resolve({ id }) };
}

function getRequest(): Request {
  return new Request(URL_BASE);
}

function postRequest(body: unknown): Request {
  return new Request(URL_BASE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function expectNoServerCall(): void {
  expect(mocks.listTaskFiles).not.toHaveBeenCalled();
  expect(mocks.attachTaskFile).not.toHaveBeenCalled();
}

/**
 * Nạp lại route với module cache sạch: factory `vi.mock("@/modules/tasks/services/server/task-files")` chạy lại nếu route
 * import `@/modules/tasks/services/server/task-files`, nên `serverModuleLoaded` phản ánh đúng lần gọi này.
 */
async function freshRoute(): Promise<RouteModule> {
  vi.resetModules();
  vi.doMock("@/modules/tasks/services/server/task-files", serverTaskFilesModule);
  return import("./route");
}

const STATIC_ROUTE: RouteModule = { GET, POST };

const CALLS = [
  ["GET", (id: string, route: RouteModule) => route.GET(getRequest(), context(id))],
  ["POST", (id: string, route: RouteModule) => route.POST(postRequest(VALID_BODY), context(id))],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.listTaskFiles.mockResolvedValue([FILE]);
  mocks.attachTaskFile.mockResolvedValue({ ok: true, file: FILE });
});

describe.each(CALLS)("%s /api/tasks/[id]/files — phiên và id", (_method, call) => {
  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expectNoServerCall();
  });

  it("trả 503 ở chế độ demo và không import @/modules/tasks/services/server/task-files", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expectNoServerCall();
  });

  it("import @/modules/tasks/services/server/task-files khi đã đăng nhập", async () => {
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBeLessThan(300);
    expect(mocks.serverModuleLoaded).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["quá 64 ký tự", "a".repeat(65)],
    ["rỗng", ""],
    ["có ký tự NUL", "tk\u00001"],
  ])("trả 404 khi id %s và không gọi hàm server", async (_label, id) => {
    const response = await call(id, STATIC_ROUTE);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
    expectNoServerCall();
  });

  it("trả 500 thông báo chung khi hàm server ném, không lộ message", async () => {
    mocks.listTaskFiles.mockRejectedValue(new Error("secret_column"));
    mocks.attachTaskFile.mockRejectedValue(new Error("secret_column"));
    const response = await call("tk_1", STATIC_ROUTE);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret_column");
  });
});

describe("GET /api/tasks/[id]/files", () => {
  it("chờ connection() trước khi đọc phiên", async () => {
    await GET(getRequest(), context());
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.connection.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.getApiUserId.mock.invocationCallOrder[0],
    );
  });

  it("trả 200 { files } và gọi server với userId + id công việc", async () => {
    const response = await GET(getRequest(), context());
    expect(response.status).toBe(200);
    const expected: TaskFilesResponse = { files: [FILE] };
    expect(await response.json()).toEqual({ data: expected, error: null });
    expect(mocks.listTaskFiles).toHaveBeenCalledWith("user_1", "tk_1");
  });

  it("trả 200 với danh sách rỗng", async () => {
    mocks.listTaskFiles.mockResolvedValue([]);
    const response = await GET(getRequest(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { files: [] }, error: null });
  });

  it("trả 404 khi công việc không có / của người khác", async () => {
    mocks.listTaskFiles.mockResolvedValue(null);
    const response = await GET(getRequest(), context("tk_other"));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
    expect(mocks.listTaskFiles).toHaveBeenCalledWith("user_1", "tk_other");
  });
});

describe("POST /api/tasks/[id]/files — body", () => {
  it("không gọi connection()", async () => {
    await POST(postRequest(VALID_BODY), context());
    expect(mocks.connection).not.toHaveBeenCalled();
  });

  it("trả 400 khi JSON hỏng", async () => {
    const response = await POST(postRequest("{driveFileId:"), context());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Dữ liệu gửi lên không phải JSON hợp lệ" },
    });
    expect(mocks.attachTaskFile).not.toHaveBeenCalled();
  });

  it.each([
    ["thiếu driveFileId", {}],
    ["driveFileId rỗng", { driveFileId: "" }],
    ["driveFileId có dấu /", { driveFileId: "1AbCdEfGh/../IjKl" }],
    ["driveFileId quá ngắn", { driveFileId: "abc" }],
    ["driveFileId quá dài", { driveFileId: "a".repeat(129) }],
    ["driveFileId không phải chuỗi", { driveFileId: 123 }],
  ])("trả 400 khi %s", async (_label, body) => {
    const response = await POST(postRequest(body), context());
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.message).toBe("Dữ liệu gửi lên không hợp lệ");
    expect(json.error.details.fieldErrors.driveFileId).toBeDefined();
    expect(mocks.attachTaskFile).not.toHaveBeenCalled();
  });

  it.each([
    ["name", { ...VALID_BODY, name: "Tên giả" }],
    ["mimeType", { ...VALID_BODY, mimeType: "application/vnd.google-apps.document" }],
    ["taskId", { ...VALID_BODY, taskId: "tk_2" }],
  ])("trả 400 khi có khoá lạ %s", async (_label, body) => {
    const response = await POST(postRequest(body), context());
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toBe("Dữ liệu gửi lên không hợp lệ");
    expect(mocks.attachTaskFile).not.toHaveBeenCalled();
  });

  it.each([
    ["mảng", []],
    ["null", null],
    ["chuỗi", "abc"],
  ])("trả 400 khi body là %s", async (_label, body) => {
    const response = await POST(postRequest(JSON.stringify(body)), context());
    expect(response.status).toBe(400);
    expect(mocks.attachTaskFile).not.toHaveBeenCalled();
  });
});

describe("POST /api/tasks/[id]/files — kết quả", () => {
  it("trả 201 { file } và gọi server với userId, id công việc, input đã parse", async () => {
    const response = await POST(postRequest(VALID_BODY), context());
    expect(response.status).toBe(201);
    const expected: AttachTaskFileResponse = { file: FILE };
    expect(await response.json()).toEqual({ data: expected, error: null });
    expect(mocks.attachTaskFile).toHaveBeenCalledWith("user_1", "tk_1", { driveFileId: DRIVE_FILE_ID });
  });

  it("not_found → 404 không có code", async () => {
    mocks.attachTaskFile.mockResolvedValue({ ok: false, reason: "not_found" });
    const response = await POST(postRequest(VALID_BODY), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
  });

  it.each([
    ["drive_not_connected", 403, "drive_not_connected", "Bạn chưa kết nối Google Drive"],
    [
      "invalid_target",
      404,
      "invalid_target",
      "File này không mở được bằng Taskeo hoặc không phải Google Docs / Sheets / Slides",
    ],
    ["already_attached", 409, "already_attached", "File này đã được gắn vào công việc rồi"],
    ["too_many_files", 409, "too_many_files", "Mỗi công việc chỉ gắn được tối đa 50 file"],
  ])("%s → %i code %s", async (reason, status, code, message) => {
    mocks.attachTaskFile.mockResolvedValue({ ok: false, reason });
    const response = await POST(postRequest(VALID_BODY), context());
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ data: null, error: { message, code } });
  });

  it("drive_error → 502 không có code", async () => {
    mocks.attachTaskFile.mockResolvedValue({ ok: false, reason: "drive_error" });
    const response = await POST(postRequest(VALID_BODY), context());
    expect(response.status).toBe(502);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBeUndefined();
    expect(json.error.message).toContain("Google Drive");
  });

  it("reason lạ → 500 chung", async () => {
    mocks.attachTaskFile.mockResolvedValue({ ok: false, reason: "something_else" });
    const response = await POST(postRequest(VALID_BODY), context());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("something_else");
  });
});
