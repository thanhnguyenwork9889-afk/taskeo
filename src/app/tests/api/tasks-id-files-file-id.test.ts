import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiUserId: vi.fn(),
  detachTaskFile: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
const serverTaskFilesModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { detachTaskFile: mocks.detachTaskFile };
});

vi.mock("@/modules/tasks/services/server/task-files", serverTaskFilesModule);

import { DELETE } from "../../api/tasks/[id]/files/[driveFileId]/route";

type RouteModule = typeof import("../../api/tasks/[id]/files/[driveFileId]/route");

const DRIVE_FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";
const NOT_FOUND = "Không tìm thấy file trong công việc này";

function context(id = "tk_1", driveFileId = DRIVE_FILE_ID) {
  return { params: Promise.resolve({ id, driveFileId }) };
}

function deleteRequest(): Request {
  return new Request(`http://localhost/api/tasks/tk_1/files/${DRIVE_FILE_ID}`, { method: "DELETE" });
}

async function freshRoute(): Promise<RouteModule> {
  vi.resetModules();
  vi.doMock("@/modules/tasks/services/server/task-files", serverTaskFilesModule);
  return import("../../api/tasks/[id]/files/[driveFileId]/route");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.detachTaskFile.mockResolvedValue(true);
});

describe("DELETE /api/tasks/[id]/files/[driveFileId] — phiên", () => {
  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.detachTaskFile).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo và không import @/modules/tasks/services/server/task-files", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.detachTaskFile).not.toHaveBeenCalled();
  });

  it("import @/modules/tasks/services/server/task-files khi đã đăng nhập", async () => {
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(204);
    expect(mocks.serverModuleLoaded).toHaveBeenCalledTimes(1);
  });
});

describe("DELETE /api/tasks/[id]/files/[driveFileId] — id", () => {
  it.each([
    ["id công việc quá 64 ký tự", "a".repeat(65), DRIVE_FILE_ID],
    ["id công việc rỗng", "", DRIVE_FILE_ID],
    ["id công việc có NUL", "tk\u00001", DRIVE_FILE_ID],
    ["driveFileId quá ngắn", "tk_1", "abc"],
    ["driveFileId quá dài", "tk_1", "a".repeat(129)],
    ["driveFileId rỗng", "tk_1", ""],
    ["driveFileId có ký tự lạ", "tk_1", "1AbCdEfGh.IjKl"],
    ["driveFileId có dấu cách", "tk_1", "1AbCdEfGh IjKl"],
  ])("trả 404 khi %s và không gọi hàm server", async (_label, id, driveFileId) => {
    const response = await DELETE(deleteRequest(), context(id, driveFileId));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
    expect(mocks.detachTaskFile).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/tasks/[id]/files/[driveFileId] — kết quả", () => {
  it("trả 204 với body rỗng", async () => {
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(mocks.detachTaskFile).toHaveBeenCalledWith("user_1", "tk_1", DRIVE_FILE_ID);
  });

  it.each([
    ["công việc lạ / của người khác", "tk_other"],
    ["file chưa gắn", "tk_1"],
  ])("trả 404 khi %s", async (_label, id) => {
    mocks.detachTaskFile.mockResolvedValue(false);
    const response = await DELETE(deleteRequest(), context(id));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
    expect(mocks.detachTaskFile).toHaveBeenCalledWith("user_1", id, DRIVE_FILE_ID);
  });

  it("trả 500 thông báo chung khi DB lỗi, không lộ message", async () => {
    mocks.detachTaskFile.mockRejectedValue(new Error("secret_fk"));
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret_fk");
  });
});
