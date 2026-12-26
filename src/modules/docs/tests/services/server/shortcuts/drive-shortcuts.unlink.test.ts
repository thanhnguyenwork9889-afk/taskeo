import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DriveFilesClient } from "@/core/google/drive-folders/drive-folders";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
}));

vi.mock("@/core/google/oauth/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));
vi.mock("@/core/google/oauth/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import { DOC_KIND_MIME, DRIVE_SHORTCUT_MIME, DRIVE_UNLINK_FIELDS } from "@/shared/utils/google/drive-files";

import { DRIVE_TOTAL_TIMEOUT_MS, type DriveProvisionDeps } from "@/core/google/drive-folders/drive-provision";
import { unlinkDriveShortcut } from "../../../../services/server/shortcuts/drive-shortcuts";
import { GOOGLE_SCOPES } from "@/core/google/oauth/scopes";

const USER = "user-1";
const SHORTCUT = "shortcut_id_789";
const SPACE_FOLDER = "space_folder_id_1";
const PROJECT_FOLDER = "project_folder_id_2";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const SECRET_NAME = "Bí mật lương thưởng";

const LOG = "[google/drive] Không bỏ gắn được lối tắt Drive";

const allowedParentIds: ReadonlySet<string> = new Set([SPACE_FOLDER, PROJECT_FOLDER]);
const input = { fileId: SHORTCUT, allowedParentIds };

function shortcut(extra: Record<string, unknown> = {}) {
  return { id: SHORTCUT, mimeType: DRIVE_SHORTCUT_MIME, parents: [PROJECT_FOLDER], trashed: false, ...extra };
}

function fakeDrive() {
  const get = vi.fn().mockResolvedValue({ data: shortcut() });
  const update = vi.fn().mockResolvedValue({ data: { id: SHORTCUT } });
  const list = vi.fn();
  const create = vi.fn();
  const drive = { files: { get, update, list, create } } as unknown as DriveFilesClient;
  return { drive, get, update };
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
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL} ${SECRET_NAME}`);
  const errors = reason === undefined ? undefined : [{ reason, message: `${SECRET_TOKEN} ${SECRET_NAME}` }];
  return Object.assign(error, {
    status,
    config: { url: SECRET_URL, headers: { Authorization: `Bearer ${SECRET_TOKEN}` } },
    response: { status, data: { error: { message: `${SECRET_TOKEN} ${SECRET_NAME}`, ...(errors && { errors }) } } },
  });
}

function fakeRevokedError() {
  const error = new Error(`invalid_grant ${SECRET_TOKEN}`);
  return Object.assign(error, {
    name: "GaxiosError",
    status: 400,
    [Symbol.for("gaxios-gaxios-error")]: true,
    config: { url: "https://oauth2.googleapis.com/token", data: `refresh_token=${SECRET_TOKEN}` },
    response: { status: 400, data: { error: "invalid_grant", error_description: "Token has been expired or revoked." } },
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
  for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", SECRET_NAME, "Request failed", SHORTCUT]) {
    expect(json).not.toContain(secret);
  }
}

describe("unlinkDriveShortcut — kết nối", () => {
  it("không có scope → not_connected, không gọi getDrive, không log", async () => {
    const { drive, get, update } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockResolvedValue(false);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_connected" });
    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getDrive).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("deps mặc định, không có scope → không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(unlinkDriveShortcut(USER, input)).resolves.toEqual({ status: "not_connected" });
    expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.drive);
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleDrive).not.toHaveBeenCalled();
  });

  it.each(["GoogleNotConnectedError", "GoogleScopeMissingError"])("%s → not_connected, không log", async (name) => {
    const { drive, get } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive);
    getDrive.mockRejectedValue(namedError(name));

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_connected" });
    expect(get).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("token bị thu hồi ở get → not_connected, không update, không log", async () => {
    const { drive, get, update } = fakeDrive();
    get.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_connected" });
    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("unlinkDriveShortcut — bỏ gắn", () => {
  it.each([[[PROJECT_FOLDER]], [[SPACE_FOLDER]], [["other_folder", SPACE_FOLDER]]])(
    "lối tắt có cha %j thuộc danh sách → ok, get / update đúng tham số và signal",
    async (parents) => {
      const { drive, get, update } = fakeDrive();
      get.mockResolvedValue({ data: shortcut({ parents }) });
      const { deps } = fakeDeps(drive);

      await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "ok" });
      expect(get).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledWith(
        { fileId: SHORTCUT, fields: DRIVE_UNLINK_FIELDS },
        { signal: expect.any(AbortSignal) },
      );
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith(
        { fileId: SHORTCUT, requestBody: { trashed: true }, fields: "id" },
        { signal: expect.any(AbortSignal) },
      );
      const signal = update.mock.calls[0]?.[1].signal as AbortSignal;
      expect(signal).toBe(get.mock.calls[0]?.[1].signal);
      expect(signal.aborted).toBe(false);
      expect(errorSpy).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["file thường (Docs)", { mimeType: DOC_KIND_MIME.doc }],
    ["thư mục", { mimeType: "application/vnd.google-apps.folder" }],
    ["không có mimeType", { mimeType: undefined }],
    ["lối tắt đã vào thùng rác", { trashed: true }],
    ["cha ngoài danh sách", { parents: ["someone_elses_folder"] }],
    ["không có cha", { parents: undefined }],
    ["cha rỗng", { parents: [] }],
  ])("%s → not_found, không update, không log", async (_label, extra) => {
    const { drive, get, update } = fakeDrive();
    get.mockResolvedValue({ data: shortcut(extra) });
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_found" });
    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("danh sách thư mục được phép rỗng → not_found, không update", async () => {
    const { drive, update } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, { fileId: SHORTCUT, allowedParentIds: new Set() }, deps)).resolves.toEqual({
      status: "not_found",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ["404", fakeGaxiosError(404)],
    ["403 forbidden", fakeGaxiosError(403, "forbidden")],
    ["403 insufficientFilePermissions", fakeGaxiosError(403, "insufficientFilePermissions")],
    ["403 appNotAuthorizedToFile", fakeGaxiosError(403, "appNotAuthorizedToFile")],
    ["403 không reason", fakeGaxiosError(403)],
  ])("get %s → not_found, không update, không log", async (_label, error) => {
    const { drive, get, update } = fakeDrive();
    get.mockRejectedValue(error);
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_found" });
    expect(update).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("unlinkDriveShortcut — lỗi", () => {
  it.each(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"])(
    "get 403 %s → error, không update, log an toàn có reason + step get",
    async (reason) => {
      const { drive, get, update } = fakeDrive();
      get.mockRejectedValue(fakeGaxiosError(403, reason));
      const { deps } = fakeDeps(drive);

      await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "error" });
      expect(update).not.toHaveBeenCalled();
      expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 403, reason, step: "get" });
    },
  );

  it.each([400, 401, 429, 500])("get %i → error, không update, log step get", async (status) => {
    const { drive, get, update } = fakeDrive();
    get.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "error" });
    expect(update).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status, step: "get" });
  });

  it.each([400, 429, 500])("update %i → error, log step update", async (status) => {
    const { drive, update } = fakeDrive();
    update.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status, step: "update" });
  });

  it.each([
    ["404", fakeGaxiosError(404)],
    ["403 forbidden", fakeGaxiosError(403, "forbidden")],
    ["403 insufficientFilePermissions", fakeGaxiosError(403, "insufficientFilePermissions")],
    ["403 không reason", fakeGaxiosError(403)],
  ])("update %s (lối tắt biến mất giữa get và update) → not_found, không log", async (_label, error) => {
    const { drive, get, update } = fakeDrive();
    update.mockRejectedValue(error);
    const { deps } = fakeDeps(drive);

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "not_found" });
    expect(get).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"])(
    "update 403 %s → error, log an toàn có reason + step update",
    async (reason) => {
      const { drive, update } = fakeDrive();
      update.mockRejectedValue(fakeGaxiosError(403, reason));
      const { deps } = fakeDeps(drive);

      await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "error" });
      expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 403, reason, step: "update" });
    },
  );

  it("hasDriveScope ném → error, không getDrive, log không step", async () => {
    const { drive } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockRejectedValue(namedError("PrismaClientKnownRequestError"));

    await expect(unlinkDriveShortcut(USER, input, deps)).resolves.toEqual({ status: "error" });
    expect(getDrive).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, error: "PrismaClientKnownRequestError" });
  });

  it("quá hạn tổng khi get → error, TimeoutError, signal huỷ, không update", async () => {
    vi.useFakeTimers();
    const { drive, get, update } = fakeDrive();
    get.mockReturnValue(new Promise(() => {}));
    const { deps } = fakeDeps(drive);

    const pending = unlinkDriveShortcut(USER, input, deps);
    await vi.advanceTimersByTimeAsync(DRIVE_TOTAL_TIMEOUT_MS - 1);
    expect(errorSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect((get.mock.calls[0]?.[1].signal as AbortSignal).aborted).toBe(true);
    expect(update).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", step: "get" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("quá hạn khi update (AbortError muộn) → error TimeoutError, step update", async () => {
    vi.useFakeTimers();
    const { drive, update } = fakeDrive();
    update.mockImplementation(
      (_params: unknown, { signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(namedError("AbortError")))),
    );
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const pending = unlinkDriveShortcut(USER, input, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect((update.mock.calls[0]?.[1].signal as AbortSignal).aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", step: "update" });
  });
});
