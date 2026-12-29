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

import { DOC_KIND_MIME, DRIVE_RESOLVE_FIELDS, DRIVE_SHORTCUT_MIME, DRIVE_TARGET_FIELDS } from "@/shared/utils/google/drive-files";

import type { DriveProvisionDeps } from "@/core/google/drive-folders/drive-provision";
import { checkTarget, resolveDriveTarget } from "../../../../services/server/shortcuts/drive-target";
import { GOOGLE_SCOPES } from "@/core/google/oauth/scopes";

const USER = "user-1";
const FILE = "plain_file_id_123";
const SHORTCUT = "shortcut_id_456";
const TARGET = "target_file_id_789";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const SECRET_NAME = "Bí mật lương thưởng";

const LOG = "[google/drive] Không đọc được file Drive để gắn vào công việc";
const FORBIDDEN_LOG = "[google/drive] Không đọc được file đích (403, kiểm tra appId Google Picker)";

function plainFile(extra: Record<string, unknown> = {}) {
  return { id: FILE, name: "  Kế   hoạch  ", mimeType: DOC_KIND_MIME.doc, trashed: false, ...extra };
}

function shortcutFile(details: Record<string, unknown> | null = { targetId: TARGET, targetMimeType: DOC_KIND_MIME.sheet }) {
  return { id: SHORTCUT, name: "Lối tắt", mimeType: DRIVE_SHORTCUT_MIME, trashed: false, shortcutDetails: details };
}

function targetFile(extra: Record<string, unknown> = {}) {
  return { id: TARGET, name: "  Ngân   sách ", mimeType: DOC_KIND_MIME.sheet, trashed: false, ...extra };
}

function fakeDrive(files: Record<string, unknown> = { [FILE]: plainFile() }) {
  const get = vi.fn(async ({ fileId }: { fileId: string }) => {
    const value = files[fileId];
    if (value instanceof Error) throw value;
    if (value === undefined) throw fakeGaxiosError(404);
    return { data: value };
  });
  const drive = { files: { get } } as unknown as DriveFilesClient;
  return { drive, get };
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

function expectNoSecrets() {
  const json = JSON.stringify(errorSpy.mock.calls);
  for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", SECRET_NAME, "Request failed", "Kế", "Ngân"]) {
    expect(json).not.toContain(secret);
  }
}

function expectSafeSingleLog(expected: Record<string, unknown>, expectedMessage = LOG) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(expectedMessage);
  expect(fields).toEqual(expected);
  expectNoSecrets();
}

describe("resolveDriveTarget — kết nối", () => {
  it("không có scope → not_connected, không gọi getDrive, không log", async () => {
    const { drive, get } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockResolvedValue(false);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "not_connected" });
    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getDrive).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("deps mặc định: không có scope drive.file → không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(resolveDriveTarget(USER, FILE)).resolves.toEqual({ status: "not_connected" });
    expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.drive);
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleDrive).not.toHaveBeenCalled();
  });

  it.each(["GoogleNotConnectedError", "GoogleScopeMissingError"])("%s → not_connected, không log", async (name) => {
    const { drive } = fakeDrive();
    const { deps } = fakeDeps(drive, { getDrive: vi.fn().mockRejectedValue(namedError(name)) });

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("token bị thu hồi (invalid_grant) → not_connected, không log", async () => {
    const { drive } = fakeDrive({ [FILE]: fakeRevokedError() });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("resolveDriveTarget — file thường", () => {
  it("Docs hợp lệ → ok với id, tên chuẩn hoá, mimeType từ Drive", async () => {
    const { drive, get } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({
      status: "ok",
      id: FILE,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith({ fileId: FILE, fields: DRIVE_RESOLVE_FIELDS }, { signal: expect.any(AbortSignal) });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("tên rỗng → tên mặc định", async () => {
    const { drive } = fakeDrive({ [FILE]: plainFile({ name: "   " }) });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toMatchObject({ status: "ok", name: "Tài liệu không tên" });
  });

  it.each([
    ["thùng rác", plainFile({ trashed: true })],
    ["mime lạ", plainFile({ mimeType: "application/pdf" })],
    ["Slides", plainFile({ mimeType: "application/vnd.google-apps.presentation" })],
    ["thiếu mime", plainFile({ mimeType: undefined })],
  ])("%s → invalid_target", async (_, data) => {
    const { drive } = fakeDrive({ [FILE]: data });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("Drive 404 → invalid_target, không log", async () => {
    const { drive } = fakeDrive({});
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each(["appNotAuthorizedToFile", "insufficientFilePermissions", undefined])(
    "403 quyền (%s) → invalid_target, log một dòng gợi ý appId",
    async (reason) => {
      const { drive } = fakeDrive({ [FILE]: fakeGaxiosError(403, reason) });
      const { deps } = fakeDeps(drive);

      await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "invalid_target" });
      expectSafeSingleLog(
        reason === undefined ? { userId: USER, error: "GaxiosError", status: 403 } : { userId: USER, error: "GaxiosError", status: 403, reason },
        FORBIDDEN_LOG,
      );
    },
  );

  it("403 rate limit → error, log một dòng có reason và step get", async () => {
    const { drive } = fakeDrive({ [FILE]: fakeGaxiosError(403, "userRateLimitExceeded") });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 403, reason: "userRateLimitExceeded", step: "get" });
  });

  it("500 → error, log an toàn với step get", async () => {
    const { drive } = fakeDrive({ [FILE]: fakeGaxiosError(500) });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 500, step: "get" });
  });

  it("lỗi lạ ở getDrive → error, log không có step", async () => {
    const { drive } = fakeDrive();
    const { deps } = fakeDeps(drive, { getDrive: vi.fn().mockRejectedValue(namedError("TypeError")) });

    await expect(resolveDriveTarget(USER, FILE, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "TypeError" });
  });
});

describe("resolveDriveTarget — lối tắt", () => {
  it("lối tắt → id, tên và mimeType của file đích", async () => {
    const { drive, get } = fakeDrive({ [SHORTCUT]: shortcutFile(), [TARGET]: targetFile() });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toEqual({
      status: "ok",
      id: TARGET,
      name: "Ngân sách",
      mimeType: DOC_KIND_MIME.sheet,
    });
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0][0]).toEqual({ fileId: SHORTCUT, fields: DRIVE_RESOLVE_FIELDS });
    expect(get.mock.calls[1][0]).toEqual({ fileId: TARGET, fields: DRIVE_RESOLVE_FIELDS });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("mimeType trả về là của đích thật, không theo targetMimeType của lối tắt", async () => {
    const { drive } = fakeDrive({
      [SHORTCUT]: shortcutFile({ targetId: TARGET, targetMimeType: DOC_KIND_MIME.doc }),
      [TARGET]: targetFile({ mimeType: DOC_KIND_MIME.sheet }),
    });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toMatchObject({ status: "ok", mimeType: DOC_KIND_MIME.sheet });
  });

  it.each([
    ["đích trong thùng rác", targetFile({ trashed: true })],
    ["đích mime lạ", targetFile({ mimeType: "application/pdf" })],
    ["đích là lối tắt", targetFile({ mimeType: DRIVE_SHORTCUT_MIME })],
  ])("%s → invalid_target", async (_, data) => {
    const { drive } = fakeDrive({ [SHORTCUT]: shortcutFile(), [TARGET]: data });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("đích 404 → invalid_target", async () => {
    const { drive, get } = fakeDrive({ [SHORTCUT]: shortcutFile() });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["targetId sai định dạng", { targetId: "../../etc?x=1", targetMimeType: DOC_KIND_MIME.doc }],
    ["targetId quá ngắn", { targetId: "abc", targetMimeType: DOC_KIND_MIME.doc }],
    ["thiếu targetId", { targetMimeType: DOC_KIND_MIME.doc }],
    ["thiếu shortcutDetails", null],
  ])("%s → invalid_target, chỉ một lần files.get", async (_, details) => {
    const { drive, get } = fakeDrive({ [SHORTCUT]: shortcutFile(details), [TARGET]: targetFile() });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("lối tắt trong thùng rác (đích còn tốt) → invalid_target, chỉ một lần files.get, không log", async () => {
    const { drive, get } = fakeDrive({ [SHORTCUT]: { ...shortcutFile(), trashed: true }, [TARGET]: targetFile() });
    const { deps } = fakeDeps(drive);

    await expect(resolveDriveTarget(USER, SHORTCUT, deps)).resolves.toEqual({ status: "invalid_target" });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][0]).toEqual({ fileId: SHORTCUT, fields: DRIVE_RESOLVE_FIELDS });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("đích 403 quyền → invalid_target; đích 403 rate limit → error với step target", async () => {
    const forbidden = fakeDrive({ [SHORTCUT]: shortcutFile(), [TARGET]: fakeGaxiosError(403, "appNotAuthorizedToFile") });
    await expect(resolveDriveTarget(USER, SHORTCUT, fakeDeps(forbidden.drive).deps)).resolves.toEqual({ status: "invalid_target" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 403, reason: "appNotAuthorizedToFile" }, FORBIDDEN_LOG);

    errorSpy.mockClear();
    const limited = fakeDrive({ [SHORTCUT]: shortcutFile(), [TARGET]: fakeGaxiosError(403, "rateLimitExceeded") });
    await expect(resolveDriveTarget(USER, SHORTCUT, fakeDeps(limited.drive).deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status: 403, reason: "rateLimitExceeded", step: "target" });
  });
});

describe("resolveDriveTarget — hạn tổng", () => {
  it("quá hạn ở bước đích → error, log TimeoutError với step target", async () => {
    vi.useFakeTimers();
    const { drive, get } = fakeDrive({ [SHORTCUT]: shortcutFile() });
    get.mockImplementation(async ({ fileId }: { fileId: string }) => {
      if (fileId === SHORTCUT) return { data: shortcutFile() };
      return new Promise(() => {});
    });
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 1_000 });

    const pending = resolveDriveTarget(USER, SHORTCUT, deps);
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(pending).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", step: "target" });
  });

  it("hạn mặc định là 10 s cho cả hai lời gọi", async () => {
    vi.useFakeTimers();
    const { drive, get } = fakeDrive();
    get.mockImplementation(() => new Promise(() => {}));
    const { deps } = fakeDeps(drive);

    let settled = false;
    const pending = resolveDriveTarget(USER, FILE, deps).then((r) => {
      settled = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", step: "get" });
  });
});

describe("checkTarget", () => {
  it("mặc định xin DRIVE_TARGET_FIELDS và trả cả mimeType, parents", async () => {
    const { drive, get } = fakeDrive({ [TARGET]: targetFile({ parents: ["p1"] }) });

    await expect(checkTarget(drive, TARGET, new AbortController().signal, USER)).resolves.toEqual({
      status: "ok",
      name: "Ngân sách",
      kind: "sheet",
      mimeType: DOC_KIND_MIME.sheet,
      parents: ["p1"],
    });
    expect(get.mock.calls[0][0]).toEqual({ fileId: TARGET, fields: DRIVE_TARGET_FIELDS });
  });

  it("nhận tham số fields", async () => {
    const { drive, get } = fakeDrive({ [TARGET]: targetFile() });

    await checkTarget(drive, TARGET, new AbortController().signal, USER, DRIVE_RESOLVE_FIELDS);
    expect(get.mock.calls[0][0]).toEqual({ fileId: TARGET, fields: DRIVE_RESOLVE_FIELDS });
  });
});
