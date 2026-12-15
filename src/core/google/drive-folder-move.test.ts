import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DriveFilesClient } from "./drive-folders";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
}));

vi.mock("./granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));
vi.mock("./client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import type { DriveProvisionDeps } from "./drive-provision";
import { MAX_FILES_PER_MOVE, moveDriveFolderFiles } from "./drive-folder-move";

const USER = "user-1";
const FROM = "from_folder_secret_1";
const TO = "to_folder_secret_2";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const LOG = "[google/drive] Không chuyển được file Drive";
const FOLDER_MIME = "application/vnd.google-apps.folder";

function fileIds(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));
}

function fakeDrive() {
  const list = vi.fn().mockResolvedValue({ data: { files: [] } });
  const update = vi.fn().mockResolvedValue({ data: { id: "x" } });
  const drive = { files: { get: vi.fn(), list, create: vi.fn(), update } } as unknown as DriveFilesClient;
  return { drive, list, update };
}

function fakeDeps(drive: DriveFilesClient, overrides: Partial<DriveProvisionDeps> = {}) {
  const hasDriveScope = vi.fn<DriveProvisionDeps["hasDriveScope"]>().mockResolvedValue(true);
  const getDrive = vi.fn<DriveProvisionDeps["getDrive"]>().mockResolvedValue(drive);
  const deps: DriveProvisionDeps = { hasDriveScope, getDrive, ...overrides };
  return { deps, hasDriveScope, getDrive };
}

function fakeGaxiosError(status: number, extra: Record<string, unknown> = {}) {
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL} ${FROM}`);
  return Object.assign(error, {
    status,
    config: { url: SECRET_URL, headers: { Authorization: `Bearer ${SECRET_TOKEN}` } },
    response: { status, data: { error: { message: SECRET_TOKEN }, ...extra } },
  });
}

function invalidGrant() {
  return fakeGaxiosError(400, { error: "invalid_grant" });
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("moveDriveFolderFiles", () => {
  it("files.list: q loại thư mục / thùng rác, id đã thoát, chỉ xin id", async () => {
    const { drive, list } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: "a'b\\c", toFolderId: TO }, deps);

    expect(list).toHaveBeenCalledTimes(1);
    const [params, options] = list.mock.calls[0] as [Record<string, unknown>, { signal?: AbortSignal }];
    expect(params.q).toBe(`'a\\'b\\\\c' in parents and mimeType != '${FOLDER_MIME}' and trashed=false`);
    expect(params.fields).toBe("nextPageToken, files(id)");
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("files.update từng file: addParents = đích, removeParents = nguồn, chỉ xin id, có signal", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "f1" }, { id: "f2" }] } });
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps)).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(2);
    for (const [index, id] of ["f1", "f2"].entries()) {
      const [params, options] = update.mock.calls[index] as [Record<string, unknown>, { signal?: AbortSignal }];
      expect(params).toEqual({ fileId: id, addParents: TO, removeParents: FROM, fields: "id" });
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("danh sách rỗng: không gọi files.update", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("phân trang theo nextPageToken và dừng ở giới hạn số file", async () => {
    const { drive, list, update } = fakeDrive();
    const pageSize = MAX_FILES_PER_MOVE / 2;
    list.mockImplementation(async (params: { pageToken?: string }) => ({
      data: { files: fileIds(params.pageToken ?? "p0-", pageSize), nextPageToken: `${params.pageToken ?? "p0-"}n` },
    }));
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(MAX_FILES_PER_MOVE).toBeLessThanOrEqual(200);
    expect(list).toHaveBeenCalledTimes(2);
    expect((list.mock.calls[1]?.[0] as { pageToken?: string }).pageToken).toBe("p0-n");
    expect(update).toHaveBeenCalledTimes(MAX_FILES_PER_MOVE);
  });

  it("trang trả nhiều hơn phần còn lại: chỉ chuyển tới giới hạn", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", MAX_FILES_PER_MOVE + 50), nextPageToken: "more" } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(list).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(MAX_FILES_PER_MOVE);
  });

  it("chưa có scope drive.file: không gọi getDrive", async () => {
    const { drive } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive, {
      hasDriveScope: vi.fn().mockResolvedValue(false),
    });

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(getDrive).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("invalid_grant: im lặng, không ném", async () => {
    const { drive, list } = fakeDrive();
    list.mockRejectedValue(invalidGrant());
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps)).resolves.toBeUndefined();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("chưa kết nối (getDrive ném GoogleNotConnectedError): im lặng", async () => {
    const { drive } = fakeDrive();
    const notConnected = Object.assign(new Error("x"), { name: "GoogleNotConnectedError" });
    const { deps } = fakeDeps(drive, { getDrive: vi.fn().mockRejectedValue(notConnected) });

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps)).resolves.toBeUndefined();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("lỗi 500: log đúng một dòng, không chứa id / token / URL, không ném", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "file_secret_id" }] } });
    update.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps)).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
    expect(message).toBe(LOG);
    expect(fields).toEqual({ userId: USER, op: "move", error: "GaxiosError", status: 500 });
    const json = JSON.stringify(errorSpy.mock.calls);
    for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", "Request failed", FROM, TO, "file_secret_id"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("quá hạn: huỷ qua signal, log một dòng, không ném", async () => {
    vi.useFakeTimers();
    const { drive, list } = fakeDrive();
    let seenSignal: AbortSignal | undefined;
    list.mockImplementation((_params: unknown, options: { signal?: AbortSignal }) => {
      seenSignal = options.signal;
      return new Promise(() => {});
    });
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const pending = moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);
    await vi.advanceTimersByTimeAsync(60);
    await expect(pending).resolves.toBeUndefined();

    expect(seenSignal?.aborted).toBe(true);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, op: "move", error: "TimeoutError" });
  });

  it("404 / 403 quyền ở một file: bỏ qua file đó, file sau vẫn chạy, không log", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "f1" }, { id: "f2" }, { id: "f3" }] } });
    update
      .mockRejectedValueOnce(fakeGaxiosError(404))
      .mockRejectedValueOnce(fakeGaxiosError(403))
      .mockResolvedValueOnce({ data: { id: "f3" } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(update).toHaveBeenCalledTimes(3);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("403 rate limit ở một file: không bỏ qua, log một dòng", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "f1" }, { id: "f2" }] } });
    update.mockRejectedValue(
      fakeGaxiosError(403, { error: { errors: [{ reason: "userRateLimitExceeded" }] } }),
    );
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO }, deps);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, op: "move", error: "GaxiosError", status: 403 });
  });
});
