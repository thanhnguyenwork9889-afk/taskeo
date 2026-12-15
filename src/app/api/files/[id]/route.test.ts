import { beforeEach, describe, expect, it, vi } from "vitest";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { UnlinkFileResponse } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  getApiUserId: vi.fn(),
  unlinkFile: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverDriveFilesModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { unlinkFile: mocks.unlinkFile };
});

vi.mock("@/modules/docs/services/server/drive-files", serverDriveFilesModule);

import { DELETE } from "./route";

const FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";

function context(id = FILE_ID) {
  return { params: Promise.resolve({ id }) };
}

function deleteRequest(): Request {
  return new Request(`http://localhost/api/files/${FILE_ID}`, { method: "DELETE" });
}

async function freshRoute(): Promise<typeof import("./route")> {
  vi.resetModules();
  vi.doMock("@/modules/docs/services/server/drive-files", serverDriveFilesModule);
  return import("./route");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.unlinkFile.mockResolvedValue({ ok: true });
});

describe("DELETE /api/files/[id] — phiên", () => {
  it("401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.unlinkFile).not.toHaveBeenCalled();
  });

  it("503 ở chế độ demo, không import @/modules/docs/services/server/drive-files", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.unlinkFile).not.toHaveBeenCalled();
  });

  it("import @/modules/docs/services/server/drive-files khi đã đăng nhập", async () => {
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context());
    expect(response.status).toBe(200);
    expect(mocks.serverModuleLoaded).toHaveBeenCalledTimes(1);
  });
});

describe("DELETE /api/files/[id] — id", () => {
  it.each([
    ["quá ngắn", "abc"],
    ["quá dài", "a".repeat(129)],
    ["rỗng", ""],
    ["ký tự lạ", "1AbCdEfGh/../IjK"],
    ["có dấu cách", "1AbCdEfGh IjKlMn"],
    ["có NUL", "1AbCdEfGh\u0000IjKlMn"],
  ])("id %s → 400, không import / gọi hàm server", async (_label, id) => {
    const { DELETE: freshDelete } = await freshRoute();
    const response = await freshDelete(deleteRequest(), context(id));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.data).toBeNull();
    expect(typeof body.error.message).toBe("string");
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.unlinkFile).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/files/[id] — kết quả", () => {
  it("200 { data: { id }, error: null }, gọi unlinkFile với userId của phiên và id", async () => {
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(200);
    const expected: UnlinkFileResponse = { id: FILE_ID };
    expect(await response.json()).toEqual({ data: expected, error: null });
    expect(mocks.unlinkFile).toHaveBeenCalledWith("user_1", FILE_ID);
  });

  it("not_found → 404 không có code", async () => {
    mocks.unlinkFile.mockResolvedValue({ ok: false, reason: "not_found" });
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: "Không tìm thấy file đã gắn" } });
  });

  it("drive_not_connected → 403 error.code = drive_not_connected", async () => {
    mocks.unlinkFile.mockResolvedValue({ ok: false, reason: "drive_not_connected" });
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Bạn chưa kết nối Google Drive", code: DRIVE_NOT_CONNECTED_CODE },
    });
  });

  it("drive_error → 502", async () => {
    mocks.unlinkFile.mockResolvedValue({ ok: false, reason: "drive_error" });
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Không bỏ gắn được file trên Google Drive, vui lòng thử lại sau" },
    });
  });

  it("lỗi bất ngờ → 500 chung, log ngữ cảnh, không lộ message lỗi", async () => {
    mocks.unlinkFile.mockRejectedValue(new Error("prisma secret detail"));
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.data).toBeNull();
    expect(JSON.stringify(body)).not.toContain("prisma secret detail");
    expect(console.error).toHaveBeenCalledWith("DELETE /api/files/[id]", expect.any(Object));
  });
});
