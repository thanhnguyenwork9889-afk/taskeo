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

import { checkDriveFolderUsable, ensureDriveFolderUsable } from "./drive-folder-trash";
import type { DriveProvisionDeps } from "./drive-provision";

const USER = "user-1";
const FOLDER = "folder-SECRET-ID-123";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const LOG = "[google/drive] Không kiểm được thư mục Drive";

type GetFn = DriveFilesClient["files"]["get"];
type UpdateFn = DriveFilesClient["files"]["update"];

function fakeDrive(
  getImpl: GetFn = async () => ({ data: { id: FOLDER, trashed: false } }),
  updateImpl: UpdateFn = async () => ({ data: { id: FOLDER, trashed: false } }),
) {
  const get = vi.fn<GetFn>(getImpl);
  const update = vi.fn<UpdateFn>(updateImpl);
  const drive = { files: { get, update, list: vi.fn(), create: vi.fn() } } as unknown as DriveFilesClient;
  return { drive, get, update };
}

function fakeDeps(drive: DriveFilesClient, overrides: Partial<DriveProvisionDeps> = {}) {
  const hasDriveScope = vi.fn<DriveProvisionDeps["hasDriveScope"]>().mockResolvedValue(true);
  const getDrive = vi.fn<DriveProvisionDeps["getDrive"]>().mockResolvedValue(drive);
  const deps: DriveProvisionDeps = { hasDriveScope, getDrive, ...overrides };
  return { deps, hasDriveScope, getDrive };
}

function fakeGaxiosError(status: number, reason?: string) {
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL} ${FOLDER}`);
  const errors = reason === undefined ? undefined : [{ reason, message: SECRET_TOKEN }];
  return Object.assign(error, {
    status,
    config: { url: `${SECRET_URL}&fileId=${FOLDER}`, headers: { Authorization: `Bearer ${SECRET_TOKEN}` } },
    response: { status, data: { error: { message: `${SECRET_TOKEN} ${FOLDER}`, ...(errors && { errors }) } } },
  });
}

function namedError(name: string): Error {
  const error = new Error(`chi tiết nội bộ ${SECRET_TOKEN} ${FOLDER}`);
  error.name = name;
  return error;
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.hasGoogleScope.mockReset();
  mocks.getGoogleAuth.mockReset();
  mocks.googleDrive.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function expectSafeSingleLog(expected: Record<string, unknown>) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(LOG);
  expect(fields).toEqual(expected);
  const json = JSON.stringify(errorSpy.mock.calls);
  for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", "Request failed", FOLDER]) {
    expect(json).not.toContain(secret);
  }
}

describe("ensureDriveFolderUsable", () => {
  it("thư mục còn sống → ok, đọc đúng fields, không gọi update", async () => {
    const { drive, get, update } = fakeDrive();
    const signal = new AbortController().signal;

    await expect(ensureDriveFolderUsable(drive, FOLDER, { signal })).resolves.toBe("ok");

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith({ fileId: FOLDER, fields: "id,trashed" }, { signal });
    expect(update).not.toHaveBeenCalled();
  });

  it("trashed vắng mặt → ok, không gọi update", async () => {
    const { drive, update } = fakeDrive(async () => ({ data: { id: FOLDER } }));

    await expect(ensureDriveFolderUsable(drive, FOLDER)).resolves.toBe("ok");
    expect(update).not.toHaveBeenCalled();
  });

  it("trong thùng rác → update { trashed: false } đúng fileId → ok", async () => {
    const { drive, update } = fakeDrive(async () => ({ data: { id: FOLDER, trashed: true } }));
    const signal = new AbortController().signal;

    await expect(ensureDriveFolderUsable(drive, FOLDER, { signal })).resolves.toBe("ok");

    expect(update).toHaveBeenCalledTimes(1);
    const [params, options] = update.mock.calls[0]!;
    expect(params).toMatchObject({ fileId: FOLDER, requestBody: { trashed: false } });
    expect(params?.requestBody).toEqual({ trashed: false });
    expect(params?.fields).toBe("id,trashed");
    expect(options).toEqual({ signal });
  });

  describe("expectedParent (T085)", () => {
    const ROOT = "root-folder-id-001";
    const SPACE_FOLDER = "space-folder-id-01";
    const MY_DRIVE = "my-drive-root-id01";

    /** Drive giả: `get` trả thư mục trong thùng rác; lần `update` đầu (khôi phục) trả `parents`; `list` trả gốc Taskeo. */
    function trashedDrive(restoredParents: string[] | undefined) {
      const fake = fakeDrive(
        async () => ({ data: { id: FOLDER, trashed: true } }),
        async (params) =>
          params.requestBody?.trashed === false
            ? { data: { id: FOLDER, trashed: false, parents: restoredParents } }
            : { data: { id: FOLDER } },
      );
      const list = vi.fn(async () => ({ data: { files: [{ id: ROOT }] } }));
      (fake.drive.files as unknown as { list: typeof list }).list = list;
      return { ...fake, list };
    }

    it("khôi phục ra gốc Drive của tôi → chuyển về gốc Taskeo (addParents / removeParents)", async () => {
      const { drive, update, list } = trashedDrive([MY_DRIVE]);

      await expect(ensureDriveFolderUsable(drive, FOLDER, {}, { kind: "root" })).resolves.toBe("ok");

      expect(update).toHaveBeenCalledTimes(2);
      expect(update.mock.calls[0]![0]).toMatchObject({ requestBody: { trashed: false }, fields: "id,trashed,parents" });
      expect(update.mock.calls[1]![0]).toEqual({ fileId: FOLDER, addParents: ROOT, removeParents: MY_DRIVE, fields: "id" });
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("thư mục dự án: về đúng thư mục không gian, không tìm gốc", async () => {
      const { drive, update, list } = trashedDrive([MY_DRIVE]);

      await ensureDriveFolderUsable(drive, FOLDER, {}, { kind: "folder", id: SPACE_FOLDER });

      expect(update.mock.calls[1]![0]).toMatchObject({ addParents: SPACE_FOLDER, removeParents: MY_DRIVE });
      expect(list).not.toHaveBeenCalled();
    });

    it("đã có cha đúng sau khôi phục → không gọi update lần hai", async () => {
      const { drive, update } = trashedDrive([SPACE_FOLDER]);
      await expect(ensureDriveFolderUsable(drive, FOLDER, {}, { kind: "folder", id: SPACE_FOLDER })).resolves.toBe("ok");
      expect(update).toHaveBeenCalledTimes(1);
    });

    it("không có `parents` trong phản hồi → chỉ addParents, không removeParents", async () => {
      const { drive, update } = trashedDrive(undefined);
      await ensureDriveFolderUsable(drive, FOLDER, {}, { kind: "folder", id: SPACE_FOLDER });
      expect(update.mock.calls[1]![0]).toEqual({ fileId: FOLDER, addParents: SPACE_FOLDER, fields: "id" });
    });

    it("thư mục không nằm trong thùng rác → không đụng cha dù có expectedParent", async () => {
      const { drive, update } = fakeDrive();
      await expect(ensureDriveFolderUsable(drive, FOLDER, {}, { kind: "root" })).resolves.toBe("ok");
      expect(update).not.toHaveBeenCalled();
    });

    it("không truyền expectedParent → hành vi cũ (một lần update, fields id,trashed)", async () => {
      const { drive, update } = trashedDrive([MY_DRIVE]);
      await ensureDriveFolderUsable(drive, FOLDER);
      expect(update).toHaveBeenCalledTimes(1);
      expect(update.mock.calls[0]![0]?.fields).toBe("id,trashed");
    });

    it("đưa về cha lỗi → lan ra; checkDriveFolderUsable trả error và log step reparent", async () => {
      const { drive } = fakeDrive(
        async () => ({ data: { id: FOLDER, trashed: true } }),
        async (params) => {
          if (params.requestBody?.trashed === false) return { data: { id: FOLDER, trashed: false, parents: [MY_DRIVE] } };
          throw fakeGaxiosError(500);
        },
      );
      const { deps } = fakeDeps(drive);

      await expect(
        checkDriveFolderUsable(USER, FOLDER, deps, { kind: "folder", id: SPACE_FOLDER }),
      ).resolves.toBe("error");
      expectSafeSingleLog({ userId: USER, step: "reparent", error: "GaxiosError", status: 500 });
    });
  });

  it("khôi phục xong vẫn trashed (phòng hờ, chưa gặp thật) → gone", async () => {
    const { drive, update } = fakeDrive(
      async () => ({ data: { id: FOLDER, trashed: true } }),
      async () => ({ data: { id: FOLDER, trashed: true } }),
    );

    await expect(ensureDriveFolderUsable(drive, FOLDER)).resolves.toBe("gone");
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("get 404 → gone, không gọi update", async () => {
    const { drive, update } = fakeDrive(async () => {
      throw fakeGaxiosError(404);
    });

    await expect(ensureDriveFolderUsable(drive, FOLDER)).resolves.toBe("gone");
    expect(update).not.toHaveBeenCalled();
  });

  it("get 403 (kể cả reason quyền) → lan ra, không gone", async () => {
    const error = fakeGaxiosError(403, "insufficientFilePermissions");
    const { drive, update } = fakeDrive(async () => {
      throw error;
    });

    await expect(ensureDriveFolderUsable(drive, FOLDER)).rejects.toBe(error);
    expect(update).not.toHaveBeenCalled();
  });

  it("get 500 → lan ra", async () => {
    const error = fakeGaxiosError(500);
    const { drive } = fakeDrive(async () => {
      throw error;
    });

    await expect(ensureDriveFolderUsable(drive, FOLDER)).rejects.toBe(error);
  });

  it("đối tượng thường có status 404 (không phải gaxios) → lan ra", async () => {
    const error = Object.assign(new Error("x"), { status: 404 });
    const { drive } = fakeDrive(async () => {
      throw error;
    });

    await expect(ensureDriveFolderUsable(drive, FOLDER)).rejects.toBe(error);
  });

  it("update lỗi (kể cả 404) → lan ra", async () => {
    const error = fakeGaxiosError(404);
    const { drive } = fakeDrive(
      async () => ({ data: { id: FOLDER, trashed: true } }),
      async () => {
        throw error;
      },
    );

    await expect(ensureDriveFolderUsable(drive, FOLDER)).rejects.toBe(error);
  });

  it("signal đã huỷ → ném, không gọi get", async () => {
    const { drive, get, update } = fakeDrive();
    const controller = new AbortController();
    controller.abort();

    await expect(ensureDriveFolderUsable(drive, FOLDER, { signal: controller.signal })).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("signal huỷ sau get → không gọi update", async () => {
    const controller = new AbortController();
    const { drive, update } = fakeDrive(async () => {
      controller.abort();
      return { data: { id: FOLDER, trashed: true } };
    });

    await expect(ensureDriveFolderUsable(drive, FOLDER, { signal: controller.signal })).rejects.toThrow();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("checkDriveFolderUsable", () => {
  it("còn sống → ok, không log", async () => {
    const { drive } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("ok");
    expect(getDrive).toHaveBeenCalledWith(USER);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("thùng rác → khôi phục → ok", async () => {
    const { drive, update } = fakeDrive(async () => ({ data: { id: FOLDER, trashed: true } }));
    const { deps } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("ok");
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("404 → gone, không log", async () => {
    const { drive } = fakeDrive(async () => {
      throw fakeGaxiosError(404);
    });
    const { deps } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("gone");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("không có scope → not_connected, không getDrive, không log", async () => {
    const { drive, get } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockResolvedValue(false);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("not_connected");
    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getDrive).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("deps mặc định, không có scope → không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(checkDriveFolderUsable(USER, FOLDER)).resolves.toBe("not_connected");
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleDrive).not.toHaveBeenCalled();
  });

  it("GoogleNotConnectedError → not_connected, không log", async () => {
    const { drive } = fakeDrive();
    const { deps } = fakeDeps(drive, {
      getDrive: vi.fn().mockRejectedValue(namedError("GoogleNotConnectedError")),
    });

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("not_connected");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("get 500 gaxios → error, một dòng log an toàn với step get", async () => {
    const { drive } = fakeDrive(async () => {
      throw fakeGaxiosError(500);
    });
    const { deps } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("error");
    expectSafeSingleLog({ userId: USER, step: "get", error: "GaxiosError", status: 500 });
  });

  it("get 403 → error (không gone), log step get", async () => {
    const { drive } = fakeDrive(async () => {
      throw fakeGaxiosError(403, "rateLimitExceeded");
    });
    const { deps } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("error");
    expectSafeSingleLog({ userId: USER, step: "get", error: "GaxiosError", status: 403 });
  });

  it("update 500 (khôi phục khỏi thùng rác lỗi) → restore_failed, log step untrash", async () => {
    const { drive } = fakeDrive(
      async () => ({ data: { id: FOLDER, trashed: true } }),
      async () => {
        throw fakeGaxiosError(500);
      },
    );
    const { deps } = fakeDeps(drive);

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("restore_failed");
    expectSafeSingleLog({ userId: USER, step: "untrash", error: "GaxiosError", status: 500 });
  });

  it("quá hạn (get treo) → error, huỷ signal, log TimeoutError", async () => {
    let seen: AbortSignal | undefined;
    const { drive } = fakeDrive(((_params: unknown, options?: { signal?: AbortSignal }) => {
      seen = options?.signal;
      return new Promise(() => {});
    }) as unknown as GetFn);
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 20 });

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("error");
    expect(seen?.aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, step: "get", error: "TimeoutError" });
  });

  it("hasDriveScope ném → error, không ném ra ngoài", async () => {
    const { drive } = fakeDrive();
    const { deps } = fakeDeps(drive, {
      hasDriveScope: vi.fn().mockRejectedValue(namedError("PrismaClientKnownRequestError")),
    });

    await expect(checkDriveFolderUsable(USER, FOLDER, deps)).resolves.toBe("error");
    expectSafeSingleLog({ userId: USER, step: "get", error: "PrismaClientKnownRequestError" });
  });
});
