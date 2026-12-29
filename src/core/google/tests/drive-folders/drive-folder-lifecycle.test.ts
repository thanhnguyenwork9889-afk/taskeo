import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DriveFilesClient } from "../../drive-folders/drive-folders";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
}));

vi.mock("../../oauth/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));
vi.mock("../../oauth/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import {
  DEFAULT_PROJECT_FOLDER_NAME,
  DEFAULT_SPACE_FOLDER_NAME,
  DETACHED_FOLDER_SUFFIX,
} from "@/shared/utils/google/drive-folder-name";

import { detachDriveFolder, renameDriveFolder } from "../../drive-folders/drive-folder-lifecycle";
import type { DriveProvisionDeps } from "../../drive-folders/drive-provision";

const USER = "user-1";
const FOLDER = "folder_id_secret_123";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const SECRET_NAME = "Bí mật lương thưởng";

const LOG = "[google/drive] Không đồng bộ được thư mục Drive";

function fakeDrive() {
  const get = vi.fn();
  const list = vi.fn();
  const create = vi.fn();
  const update = vi.fn().mockResolvedValue({ data: { id: FOLDER } });
  const drive = { files: { get, list, create, update } } as unknown as DriveFilesClient;
  return { drive, update, get, create };
}

function fakeDeps(drive: DriveFilesClient, overrides: Partial<DriveProvisionDeps> = {}) {
  const hasDriveScope = vi.fn<DriveProvisionDeps["hasDriveScope"]>().mockResolvedValue(true);
  const getDrive = vi.fn<DriveProvisionDeps["getDrive"]>().mockResolvedValue(drive);
  const deps: DriveProvisionDeps = { hasDriveScope, getDrive, ...overrides };
  return { deps, hasDriveScope, getDrive };
}

function namedError(name: string): Error {
  const error = new Error(`chi tiết nội bộ ${SECRET_TOKEN}`);
  error.name = name;
  return error;
}

function fakeGaxiosError(status: number, reason?: string) {
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL} ${SECRET_NAME} ${FOLDER}`);
  const errors = reason === undefined ? undefined : [{ reason, message: `${SECRET_TOKEN} ${SECRET_NAME}` }];
  return Object.assign(error, {
    status,
    config: { url: SECRET_URL, headers: { Authorization: `Bearer ${SECRET_TOKEN}` } },
    response: { status, data: { error: { message: `${SECRET_TOKEN} ${SECRET_NAME}`, ...(errors && { errors }) } } },
  });
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.hasGoogleScope.mockReset();
  mocks.getGoogleAuth.mockReset();
  mocks.googleDrive.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function expectSafeSingleLog(expected: Record<string, unknown>) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(LOG);
  expect(fields).toEqual(expected);
  const json = JSON.stringify(errorSpy.mock.calls);
  for (const secret of [
    SECRET_TOKEN,
    "googleapis.com",
    "Bearer",
    "access_token",
    SECRET_NAME,
    "Request failed",
    FOLDER,
  ]) {
    expect(json).not.toContain(secret);
  }
}

const OPS = [
  { op: "rename" as const, run: renameDriveFolder },
  { op: "detach" as const, run: detachDriveFolder },
];

describe("renameDriveFolder", () => {
  it("gọi files.update đúng fileId, tên chuẩn hoá, chỉ xin id, có signal", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await expect(
      renameDriveFolder(USER, { folderId: FOLDER, name: "  Kế\nhoạch   Q4  ", kind: "space" }, deps),
    ).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(1);
    const [params, options] = update.mock.calls[0] as [Record<string, unknown>, { signal?: AbortSignal }];
    expect(params).toEqual({ fileId: FOLDER, requestBody: { name: "Kế hoạch Q4" }, fields: "id" });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["space" as const, DEFAULT_SPACE_FOLDER_NAME],
    ["project" as const, DEFAULT_PROJECT_FOLDER_NAME],
  ])("tên rỗng → tên mặc định theo kind (%s)", async (kind, expected) => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await renameDriveFolder(USER, { folderId: FOLDER, name: " ​\n ", kind }, deps);

    expect(update.mock.calls[0]?.[0]).toMatchObject({ requestBody: { name: expected } });
  });
});

describe("detachDriveFolder", () => {
  it("đổi tên có hậu tố, gỡ 3 khoá appProperties Zest Desk (null), không gửi trashed", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await expect(
      detachDriveFolder(USER, { folderId: FOLDER, name: " Ra  mắt\t", kind: "project" }, deps),
    ).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(1);
    const [params, options] = update.mock.calls[0] as [
      { fileId: string; fields: string; requestBody: Record<string, unknown> },
      { signal?: AbortSignal },
    ];
    expect(params.fileId).toBe(FOLDER);
    expect(params.fields).toBe("id");
    expect(params.requestBody).toEqual({
      name: `Ra mắt${DETACHED_FOLDER_SUFFIX}`,
      appProperties: { taskeoRole: null, taskeoSpaceId: null, taskeoProjectId: null },
    });
    expect("trashed" in params.requestBody).toBe(false);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("tên rỗng → tên mặc định theo kind + hậu tố", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await detachDriveFolder(USER, { folderId: FOLDER, name: "", kind: "space" }, deps);

    expect(update.mock.calls[0]?.[0]).toMatchObject({
      requestBody: { name: `${DEFAULT_SPACE_FOLDER_NAME}${DETACHED_FOLDER_SUFFIX}` },
    });
  });

  it("không bao giờ gọi create / get (không xoá, không đụng nội dung)", async () => {
    const { drive, get, create } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await detachDriveFolder(USER, { folderId: FOLDER, name: "A", kind: "space" }, deps);

    expect(get).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});

describe.each(OPS)("$op — best-effort", ({ op, run }) => {
  const input = { folderId: FOLDER, name: SECRET_NAME, kind: "space" as const };

  it("không có scope drive.file → không gọi getDrive / update, không log", async () => {
    const { drive, update } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockResolvedValue(false);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getDrive).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("GoogleNotConnectedError → resolve, không log", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive, {
      getDrive: vi.fn().mockRejectedValue(namedError("GoogleNotConnectedError")),
    });

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("404 → resolve, không log", async () => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(fakeGaxiosError(404, "notFound"));
    const { deps } = fakeDeps(drive);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("403 quyền (insufficientFilePermissions) → resolve, không log", async () => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(fakeGaxiosError(403, "insufficientFilePermissions"));
    const { deps } = fakeDeps(drive);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("403 rate limit → resolve, log một dòng an toàn", async () => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(fakeGaxiosError(403, "userRateLimitExceeded"));
    const { deps } = fakeDeps(drive);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expectSafeSingleLog({ userId: USER, op, error: "GaxiosError", status: 403 });
  });

  it("500 gaxios (có Authorization, url) → resolve, log đúng một dòng không token / URL / id / tên", async () => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(drive);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expectSafeSingleLog({ userId: USER, op, error: "GaxiosError", status: 500 });
  });

  it("lỗi không phải Error (ném chuỗi) → resolve, log một dòng", async () => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(`boom ${SECRET_TOKEN}`);
    const { deps } = fakeDeps(drive);

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expectSafeSingleLog({ userId: USER, op, error: "UnknownError" });
  });

  it("quá hạn (update treo) → resolve, signal bị huỷ, log TimeoutError", async () => {
    const { drive, update } = fakeDrive();
    let seenSignal: AbortSignal | undefined;
    update.mockImplementation((_params: unknown, options: { signal?: AbortSignal }) => {
      seenSignal = options.signal;
      return new Promise(() => {});
    });
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 20 });

    await expect(run(USER, input, deps)).resolves.toBeUndefined();

    expect(seenSignal?.aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, op, error: "TimeoutError" });
  });

  it("hết hạn khi đang kiểm scope → không gọi getDrive", async () => {
    const { drive, update } = fakeDrive();
    let resolveScope!: (value: boolean) => void;
    const { deps, getDrive } = fakeDeps(drive, {
      totalTimeoutMs: 20,
      hasDriveScope: vi.fn(() => new Promise<boolean>((r) => (resolveScope = r))),
    });

    await expect(run(USER, input, deps)).resolves.toBeUndefined();
    resolveScope(true);
    await new Promise((r) => setTimeout(r, 0));

    expect(getDrive).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
