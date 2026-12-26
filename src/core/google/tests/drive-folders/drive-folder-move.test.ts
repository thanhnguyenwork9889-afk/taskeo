import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DRIVE_MOVE_RELOAD_DELAYS_MS } from "@/shared/constants/timeouts";
import type { DriveFilesClient } from "../../drive-folders/drive-folders";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
}));

vi.mock("../../oauth/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));
vi.mock("../../oauth/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import type { DriveProvisionDeps } from "../../drive-folders/drive-provision";
import { MAX_FILES_PER_MOVE, MAX_MOVE_FAILURES, MOVE_CONCURRENCY, MOVE_TOTAL_TIMEOUT_MS, moveDriveFolderFiles } from "../../drive-folders/drive-folder-move";

const USER = "user-1";
const FROM = "from_folder_secret_1";
const TO = "to_folder_secret_2";
const SPACE = "space-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const LOG = "[google/drive] Không chuyển được file Drive";
const FOLDER_MIME = "application/vnd.google-apps.folder";

function fileIds(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));
}

function validTarget(overrides: Record<string, unknown> = {}) {
  return {
    id: TO,
    mimeType: FOLDER_MIME,
    trashed: false,
    ownedByMe: true,
    appProperties: { taskeoRole: "space", taskeoSpaceId: SPACE },
    ...overrides,
  };
}

function fakeDrive() {
  const list = vi.fn().mockResolvedValue({ data: { files: [] } });
  const update = vi.fn().mockResolvedValue({ data: { id: "x" } });
  const get = vi.fn().mockResolvedValue({ data: validTarget() });
  const drive = { files: { get, list, create: vi.fn(), update } } as unknown as DriveFilesClient;
  return { drive, list, update, get };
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

    await moveDriveFolderFiles(USER, { fromFolderId: "a'b\\c", toFolderId: TO, spaceId: SPACE }, deps);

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

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps)).resolves.toBeUndefined();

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

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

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

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(MAX_FILES_PER_MOVE).toBeLessThanOrEqual(200);
    expect(list).toHaveBeenCalledTimes(2);
    expect((list.mock.calls[1]?.[0] as { pageToken?: string }).pageToken).toBe("p0-n");
    expect(update).toHaveBeenCalledTimes(MAX_FILES_PER_MOVE);
  });

  it("trang trả nhiều hơn phần còn lại: chỉ chuyển tới giới hạn", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", MAX_FILES_PER_MOVE + 50), nextPageToken: "more" } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(list).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(MAX_FILES_PER_MOVE);
  });

  it("chưa có scope drive.file: không gọi getDrive", async () => {
    const { drive } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive, {
      hasDriveScope: vi.fn().mockResolvedValue(false),
    });

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(getDrive).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("invalid_grant: im lặng, không ném", async () => {
    const { drive, list } = fakeDrive();
    list.mockRejectedValue(invalidGrant());
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps)).resolves.toBeUndefined();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("chưa kết nối (getDrive ném GoogleNotConnectedError): im lặng", async () => {
    const { drive } = fakeDrive();
    const notConnected = Object.assign(new Error("x"), { name: "GoogleNotConnectedError" });
    const { deps } = fakeDeps(drive, { getDrive: vi.fn().mockRejectedValue(notConnected) });

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps)).resolves.toBeUndefined();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("lỗi 500: log đúng một dòng, không chứa id / token / URL, không ném", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "file_secret_id" }] } });
    update.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps)).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
    expect(message).toBe(LOG);
    expect(fields).toEqual({ userId: USER, op: "move", moved: 0, total: 1, failed: 1, error: "GaxiosError", status: 500 });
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

    const pending = moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);
    await vi.advanceTimersByTimeAsync(60);
    await expect(pending).resolves.toBeUndefined();

    expect(seenSignal?.aborted).toBe(true);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, op: "move", moved: 0, total: 0, failed: 0, error: "TimeoutError" });
  });

  it("404 / 403 quyền ở một file: bỏ qua file đó, file sau vẫn chạy, không log", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "f1" }, { id: "f2" }, { id: "f3" }] } });
    update
      .mockRejectedValueOnce(fakeGaxiosError(404))
      .mockRejectedValueOnce(fakeGaxiosError(403))
      .mockResolvedValueOnce({ data: { id: "f3" } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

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

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, op: "move", moved: 0, total: 2, failed: 2, error: "GaxiosError", status: 403 });
  });
});

describe("moveDriveFolderFiles: kiểm tra thư mục đích", () => {
  it("files.get đúng 1 lần, trước files.list, với fields cố định và signal", async () => {
    const { drive, get, list } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(get).toHaveBeenCalledTimes(1);
    const [params, options] = get.mock.calls[0] as [Record<string, unknown>, { signal?: AbortSignal }];
    expect(params).toEqual({ fileId: TO, fields: "id,mimeType,trashed,ownedByMe,appProperties" });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(get.mock.invocationCallOrder[0]).toBeLessThan(list.mock.invocationCallOrder[0] as number);
  });

  it.each([
    ["sai taskeoSpaceId", { appProperties: { taskeoRole: "space", taskeoSpaceId: "other" } }],
    ["sai taskeoRole", { appProperties: { taskeoRole: "project", taskeoSpaceId: SPACE } }],
    ["không ownedByMe", { ownedByMe: false }],
    ["trashed", { trashed: true }],
    ["không phải thư mục", { mimeType: "text/plain" }],
    ["thiếu appProperties", { appProperties: undefined }],
  ])("đích %s: 0 update, log skipped một dòng", async (_name, override) => {
    const { drive, get, list, update } = fakeDrive();
    get.mockResolvedValue({ data: validTarget(override) });
    list.mockResolvedValue({ data: { files: [{ id: "f1" }] } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]).toEqual([LOG, { userId: USER, op: "move", skipped: "target_not_managed" }]);
  });

  it.each([404, 403])("%i khi files.get: 0 update, đúng 1 log target_unavailable không chứa id", async (status) => {
    const { drive, get, list, update } = fakeDrive();
    get.mockRejectedValue(fakeGaxiosError(status));
    list.mockResolvedValue({ data: { files: [{ id: "f1" }] } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]).toEqual([LOG, { userId: USER, op: "move", skipped: "target_unavailable" }]);
    const json = JSON.stringify(errorSpy.mock.calls);
    for (const secret of [TO, FROM, SECRET_TOKEN]) expect(json).not.toContain(secret);
  });

  it("5xx khi files.get: 0 update, đúng 1 log target_check_failed", async () => {
    const { drive, get, update } = fakeDrive();
    get.mockRejectedValue(fakeGaxiosError(503));
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]).toEqual([
      LOG,
      { userId: USER, op: "move", skipped: "target_check_failed", error: "GaxiosError", status: 503 },
    ]);
    const json = JSON.stringify(errorSpy.mock.calls);
    for (const secret of [TO, FROM, SECRET_TOKEN, "Bearer"]) expect(json).not.toContain(secret);
  });

  it("thu hồi khi files.get: im lặng, 0 update", async () => {
    const { drive, get, update } = fakeDrive();
    get.mockRejectedValue(invalidGrant());
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("quá hạn ngay lúc files.get: vẫn log TimeoutError như cũ, không phải target_check_failed", async () => {
    vi.useFakeTimers();
    const { drive, get } = fakeDrive();
    get.mockImplementation(() => new Promise(() => {}));
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const pending = moveDriveFolderFiles(USER, { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE }, deps);
    await vi.advanceTimersByTimeAsync(60);
    await pending;

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, op: "move", moved: 0, total: 0, failed: 0, error: "TimeoutError" });
  });
});

describe("moveDriveFolderFiles: song song và lỗi từng file", () => {
  const input = { fromFolderId: FROM, toFolderId: TO, spaceId: SPACE };

  it("không quá MOVE_CONCURRENCY update đồng thời", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", 20) } });
    const pending: Array<() => void> = [];
    let inFlight = 0;
    let peak = 0;
    update.mockImplementation(
      () =>
        new Promise((resolve) => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          pending.push(() => {
            inFlight -= 1;
            resolve({ data: { id: "x" } });
          });
        }),
    );
    const { deps } = fakeDeps(drive);

    const run = moveDriveFolderFiles(USER, input, deps);
    for (let round = 0; round < 40 && (pending.length > 0 || update.mock.calls.length < 20); round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      pending.splice(0).forEach((release) => release());
    }
    await run;

    expect(update).toHaveBeenCalledTimes(20);
    expect(peak).toBe(MOVE_CONCURRENCY);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("5xx ở một file: các file sau vẫn chuyển, log một dòng moved/total/failed không chứa id", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: [{ id: "file_secret_1" }, { id: "file_secret_2" }, { id: "file_secret_3" }] } });
    update
      .mockResolvedValueOnce({ data: { id: "a" } })
      .mockRejectedValueOnce(fakeGaxiosError(503))
      .mockResolvedValueOnce({ data: { id: "c" } });
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, input, deps);

    expect(update).toHaveBeenCalledTimes(3);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]).toEqual([
      LOG,
      { userId: USER, op: "move", moved: 2, total: 3, failed: 1, error: "GaxiosError", status: 503 },
    ]);
    const json = JSON.stringify(errorSpy.mock.calls);
    for (const secret of ["file_secret", FROM, TO, SECRET_TOKEN]) expect(json).not.toContain(secret);
  });

  it("ngắt mạch ở MAX_MOVE_FAILURES lỗi: không mở thêm việc, log một dòng", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", 60) } });
    update.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(drive);

    await moveDriveFolderFiles(USER, input, deps);

    expect(update.mock.calls.length).toBeGreaterThanOrEqual(MAX_MOVE_FAILURES);
    expect(update.mock.calls.length).toBeLessThanOrEqual(MAX_MOVE_FAILURES + MOVE_CONCURRENCY);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("thu hồi giữa chừng: dừng lượt, im lặng", async () => {
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", 30) } });
    update.mockRejectedValue(invalidGrant());
    const { deps } = fakeDeps(drive);

    await expect(moveDriveFolderFiles(USER, input, deps)).resolves.toBeUndefined();

    expect(update.mock.calls.length).toBeLessThanOrEqual(MOVE_CONCURRENCY);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("hết hạn tổng giữa lúc chuyển: dừng lượt, log một dòng TimeoutError", async () => {
    vi.useFakeTimers();
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", 30) } });
    update.mockImplementation(() => new Promise(() => {}));
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const pending = moveDriveFolderFiles(USER, input, deps);
    await vi.advanceTimersByTimeAsync(60);
    await pending;

    expect(update).toHaveBeenCalledTimes(MOVE_CONCURRENCY);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({
      userId: USER, op: "move", moved: 0, total: 30, failed: 0, error: "TimeoutError",
    });
  });

  it("update hoàn tất / lỗi muộn sau hạn: không log thêm, không mở update mới", async () => {
    vi.useFakeTimers();
    const { drive, list, update } = fakeDrive();
    list.mockResolvedValue({ data: { files: fileIds("f", 30) } });
    const settle: Array<() => void> = [];
    update.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          const index = settle.length;
          settle.push(() => (index % 2 === 0 ? resolve({ data: { id: "x" } }) : reject(fakeGaxiosError(500))));
        }),
    );
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const pending = moveDriveFolderFiles(USER, input, deps);
    await vi.advanceTimersByTimeAsync(60);
    await pending;
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(errorSpy.mock.calls);
    settle.splice(0).forEach((fn) => fn());
    await vi.advanceTimersByTimeAsync(10);

    expect(update).toHaveBeenCalledTimes(MOVE_CONCURRENCY);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorSpy.mock.calls)).toBe(logged);
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({
      userId: USER, op: "move", moved: 0, total: 30, failed: 0, error: "TimeoutError",
    });
  });
});

describe("DRIVE_MOVE_RELOAD_DELAYS_MS", () => {
  it("client tải lại file lần cuối sau khi hạn chuyển file đã hết", () => {
    expect(Math.max(...DRIVE_MOVE_RELOAD_DELAYS_MS)).toBeGreaterThan(MOVE_TOTAL_TIMEOUT_MS);
  });
});
