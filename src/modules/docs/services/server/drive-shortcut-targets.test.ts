import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DriveFilesClient } from "@/core/google/drive-folders";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleDrive: vi.fn(),
}));

vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { drive: mocks.googleDrive } }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import { DRIVE_TARGET_STATE_FIELDS } from "@/shared/utils/drive-files";

import {
  TARGET_CHECK_CONCURRENCY,
  TARGET_CHECK_TIMEOUT_MS,
  checkShortcutTargets,
} from "./drive-shortcut-targets";
import type { DriveProvisionDeps } from "@/core/google/drive-provision";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { withGoogleDeadline } from "@/core/google/deadline";

const USER = "user-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/drive/v3/files?access_token=leak";
const SECRET_NAME = "Bí mật lương thưởng";

const LOG = "[google/drive] Không kiểm được file đích của lối tắt";
const FORBIDDEN_LOG = "[google/drive] File đích lối tắt trả 403 (kiểm tra appId Google Picker / OAuth client)";

type GetFn = DriveFilesClient["files"]["get"];

function fakeDrive(impl?: GetFn) {
  const get = vi.fn<GetFn>(impl ?? (async () => ({ data: { id: "x", trashed: false } })));
  const drive = { files: { get, list: vi.fn(), create: vi.fn(), update: vi.fn() } } as unknown as DriveFilesClient;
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

/** Promise điều khiển được từ test. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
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

function expectSafeSingleLog(expected: Record<string, unknown>, ids: readonly string[] = []) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(LOG);
  expect(fields).toEqual(expected);
  const json = JSON.stringify(errorSpy.mock.calls);
  for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", SECRET_NAME, "Request failed", ...ids]) {
    expect(json).not.toContain(secret);
  }
}

function byId(map: Record<string, () => Promise<{ data: { id?: string; trashed?: boolean } }>>): GetFn {
  return (async (params: { fileId?: string }) => {
    const handler = map[params.fileId ?? ""];
    if (!handler) throw new Error("id không mong đợi");
    return handler();
  }) as unknown as GetFn;
}

describe("checkShortcutTargets — đầu vào / kết nối", () => {
  it("hằng số: tối đa 5 song song, hạn 5 s", () => {
    expect(TARGET_CHECK_CONCURRENCY).toBe(5);
    expect(TARGET_CHECK_TIMEOUT_MS).toBe(5_000);
  });

  it("danh sách rỗng → Map rỗng, không kiểm scope, không gọi Drive", async () => {
    const { drive, get } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, [], deps);

    expect(result).toEqual(new Map());
    expect(hasDriveScope).not.toHaveBeenCalled();
    expect(getDrive).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("danh sách rỗng, deps mặc định → không đọc scope, không nạp googleapis", async () => {
    await expect(checkShortcutTargets(USER, [])).resolves.toEqual(new Map());
    expect(mocks.hasGoogleScope).not.toHaveBeenCalled();
    expect(mocks.googleDrive).not.toHaveBeenCalled();
  });

  it("không có scope → mọi id unknown, không getDrive, không log", async () => {
    const { drive, get } = fakeDrive();
    const { deps, hasDriveScope, getDrive } = fakeDeps(drive);
    hasDriveScope.mockResolvedValue(false);

    const result = await checkShortcutTargets(USER, ["a", "b"], deps);

    expect(result).toEqual(new Map([["a", "unknown"], ["b", "unknown"]]));
    expect(hasDriveScope).toHaveBeenCalledWith(USER);
    expect(getDrive).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("deps mặc định, không có scope → không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    const result = await checkShortcutTargets(USER, ["a"]);

    expect(result).toEqual(new Map([["a", "unknown"]]));
    expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.drive);
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleDrive).not.toHaveBeenCalled();
  });

  it.each(["GoogleNotConnectedError", "GoogleScopeMissingError"])("getDrive ném %s → mọi id unknown, không log", async (name) => {
    const { drive, get } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive);
    getDrive.mockRejectedValue(namedError(name));

    const result = await checkShortcutTargets(USER, ["a", "b"], deps);

    expect(result).toEqual(new Map([["a", "unknown"], ["b", "unknown"]]));
    expect(get).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("hasDriveScope ném lỗi khác → mọi id unknown, một dòng log, không ném", async () => {
    const { drive } = fakeDrive();
    const { deps, hasDriveScope } = fakeDeps(drive);
    hasDriveScope.mockRejectedValue(namedError("PrismaClientKnownRequestError"));

    const result = await checkShortcutTargets(USER, ["a"], deps);

    expect(result).toEqual(new Map([["a", "unknown"]]));
    expectSafeSingleLog({ userId: USER, error: "PrismaClientKnownRequestError", unknown: 1 });
  });

  it("trùng id → mỗi id gọi một lần, getDrive một lần", async () => {
    const { drive, get } = fakeDrive();
    const { deps, getDrive } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, ["a", "b", "a", "b", "a"], deps);

    expect(result).toEqual(new Map([["a", "ok"], ["b", "ok"]]));
    expect(getDrive).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls.map(([params]) => params.fileId).sort()).toEqual(["a", "b"]);
  });
});

describe("checkShortcutTargets — trạng thái từng đích", () => {
  it("get đúng tham số và signal", async () => {
    const { drive, get } = fakeDrive();
    const { deps } = fakeDeps(drive);

    await checkShortcutTargets(USER, ["target_1"], deps);

    expect(get).toHaveBeenCalledWith(
      { fileId: "target_1", fields: DRIVE_TARGET_STATE_FIELDS },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("ok / trashed / 404 → ok / missing, không log", async () => {
    const { drive } = fakeDrive(
      byId({
        alive: async () => ({ data: { id: "alive", trashed: false } }),
        noflag: async () => ({ data: { id: "noflag" } }),
        trashed: async () => ({ data: { id: "trashed", trashed: true } }),
        gone: async () => Promise.reject(fakeGaxiosError(404)),
      }),
    );
    const { deps } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, ["alive", "noflag", "trashed", "gone"], deps);

    expect(Object.fromEntries(result)).toEqual({ alive: "ok", noflag: "ok", trashed: "missing", gone: "missing" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("403 quyền → missing; đúng một dòng log chỉ có số 403, không lộ id / token / URL / tên", async () => {
    const ids = ["forbidden_id_1", "noaccess_id_2", "perm_id_3", "bare403_id_4", "gone_id_5", "trashed_id_6", "alive_id_7"];
    const { drive } = fakeDrive(
      byId({
        forbidden_id_1: async () => Promise.reject(fakeGaxiosError(403, "forbidden")),
        noaccess_id_2: async () => Promise.reject(fakeGaxiosError(403, "appNotAuthorizedToFile")),
        perm_id_3: async () => Promise.reject(fakeGaxiosError(403, "insufficientFilePermissions")),
        bare403_id_4: async () => Promise.reject(fakeGaxiosError(403)),
        gone_id_5: async () => Promise.reject(fakeGaxiosError(404)),
        trashed_id_6: async () => ({ data: { trashed: true } }),
        alive_id_7: async () => ({ data: { trashed: false } }),
      }),
    );
    const { deps } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, ids, deps);

    expect(Object.fromEntries(result)).toEqual({
      forbidden_id_1: "missing",
      noaccess_id_2: "missing",
      perm_id_3: "missing",
      bare403_id_4: "missing",
      gone_id_5: "missing",
      trashed_id_6: "missing",
      alive_id_7: "ok",
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(FORBIDDEN_LOG, { userId: USER, forbidden: 4 });
    const json = JSON.stringify(errorSpy.mock.calls);
    for (const secret of [SECRET_TOKEN, "googleapis.com", "Bearer", "access_token", SECRET_NAME, "Request failed", ...ids]) {
      expect(json).not.toContain(secret);
    }
  });

  it("403 quyền kèm lỗi khác → một dòng 403 và một dòng lỗi, mỗi loại một lần", async () => {
    const { drive } = fakeDrive(
      byId({
        f1: async () => Promise.reject(fakeGaxiosError(403)),
        f2: async () => Promise.reject(fakeGaxiosError(403, "forbidden")),
        rate: async () => Promise.reject(fakeGaxiosError(403, "rateLimitExceeded")),
      }),
    );
    const { deps } = fakeDeps(drive);

    await checkShortcutTargets(USER, ["f1", "f2", "rate"], deps);

    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy.mock.calls.filter(([message]: unknown[]) => message === FORBIDDEN_LOG)).toEqual([
      [FORBIDDEN_LOG, { userId: USER, forbidden: 2 }],
    ]);
    expect(errorSpy).toHaveBeenCalledWith(LOG, {
      userId: USER,
      error: "GaxiosError",
      status: 403,
      reason: "rateLimitExceeded",
      unknown: 1,
    });
  });

  it("rate limit / lỗi khác → unknown; một dòng log tóm tắt, lỗi đầu tiên, không lộ token / URL / tên / id", async () => {
    const ids = ["rate_id_1", "quota_id_2", "server_id_3", "plain_id_4", "fine_id_5", "gone_id_6"];
    const { drive } = fakeDrive(
      byId({
        rate_id_1: async () => Promise.reject(fakeGaxiosError(403, "rateLimitExceeded")),
        quota_id_2: async () => Promise.reject(fakeGaxiosError(403, "userRateLimitExceeded")),
        server_id_3: async () => Promise.reject(fakeGaxiosError(500)),
        plain_id_4: async () => Promise.reject(namedError("TypeError")),
        fine_id_5: async () => ({ data: { trashed: false } }),
        gone_id_6: async () => Promise.reject(fakeGaxiosError(404)),
      }),
    );
    const { deps } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, ids, deps);

    expect(Object.fromEntries(result)).toEqual({
      rate_id_1: "unknown",
      quota_id_2: "unknown",
      server_id_3: "unknown",
      plain_id_4: "unknown",
      fine_id_5: "ok",
      gone_id_6: "missing",
    });
    expectSafeSingleLog(
      { userId: USER, error: "GaxiosError", status: 403, reason: "rateLimitExceeded", unknown: 4 },
      ids,
    );
  });

  it("token bị thu hồi ở get → unknown, không log", async () => {
    const { drive } = fakeDrive(async () => Promise.reject(fakeRevokedError()));
    const { deps } = fakeDeps(drive);

    const result = await checkShortcutTargets(USER, ["a", "b"], deps);

    expect(result).toEqual(new Map([["a", "unknown"], ["b", "unknown"]]));
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("checkShortcutTargets — giới hạn song song", () => {
  it("12 đích: không bao giờ quá 5 request cùng lúc, đủ 12 lời gọi", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `t${i}`);
    const pending: Array<ReturnType<typeof deferred<{ data: { trashed: boolean } }>>> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const { drive, get } = fakeDrive((async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const d = deferred<{ data: { trashed: boolean } }>();
      pending.push(d);
      try {
        return await d.promise;
      } finally {
        inFlight -= 1;
      }
    }) as unknown as GetFn);
    const { deps } = fakeDeps(drive);

    const run = checkShortcutTargets(USER, ids, deps);
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(5));
    // Chưa có request nào xong → không được bắt đầu request thứ 6.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(get).toHaveBeenCalledTimes(5);

    // Xả dần từng request; mỗi lần xong một thì được bắt đầu đúng một request mới.
    let resolved = 0;
    while (resolved < ids.length) {
      const next = pending[resolved];
      if (!next) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        continue;
      }
      next.resolve({ data: { trashed: resolved % 2 === 0 } });
      resolved += 1;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(inFlight).toBeLessThanOrEqual(TARGET_CHECK_CONCURRENCY);
    }

    const result = await run;
    expect(get).toHaveBeenCalledTimes(12);
    expect(maxInFlight).toBe(5);
    expect(result.size).toBe(12);
    expect([...result.values()].filter((v) => v === "missing")).toHaveLength(6);
    expect([...result.values()].filter((v) => v === "ok")).toHaveLength(6);
  });

  it("2 đích → chỉ 2 request, cả hai chạy song song", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const gate = deferred<void>();
    const { drive } = fakeDrive((async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await gate.promise;
      inFlight -= 1;
      return { data: { trashed: false } };
    }) as unknown as GetFn);
    const { deps } = fakeDeps(drive);

    const run = checkShortcutTargets(USER, ["a", "b"], deps);
    await vi.waitFor(() => expect(inFlight).toBe(2));
    gate.resolve();

    await expect(run).resolves.toEqual(new Map([["a", "ok"], ["b", "ok"]]));
    expect(maxInFlight).toBe(2);
  });
});

describe("checkShortcutTargets — quá hạn", () => {
  it("hạn mặc định 5 s: id treo → unknown sau đúng 5000 ms, signal huỷ, log TimeoutError", async () => {
    vi.useFakeTimers();
    const { drive, get } = fakeDrive(() => new Promise(() => {}));
    const { deps } = fakeDeps(drive);

    let done = false;
    const run = checkShortcutTargets(USER, ["a"], deps).then((value) => {
      done = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(TARGET_CHECK_TIMEOUT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(run).resolves.toEqual(new Map([["a", "unknown"]]));
    expect((get.mock.calls[0]?.[1]?.signal as AbortSignal).aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", unknown: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("hạn ghi đè: đích xong trước hạn giữ kết quả, đang bay / chưa bắt đầu → unknown, không bắt đầu thêm", async () => {
    vi.useFakeTimers();
    const ids = ["fast_ok", "fast_gone", "slow_1", "slow_2", "slow_3", "queued_1", "queued_2", "never_started"];
    const late = deferred<{ data: { trashed: boolean } }>();
    const { drive, get } = fakeDrive(
      byId({
        fast_ok: async () => ({ data: { trashed: false } }),
        fast_gone: async () => ({ data: { trashed: true } }),
        slow_1: () => late.promise,
        slow_2: () => new Promise(() => {}),
        slow_3: () => new Promise(() => {}),
        queued_1: () => new Promise(() => {}),
        queued_2: () => new Promise(() => {}),
        never_started: async () => ({ data: { trashed: true } }),
      }),
    );
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const run = checkShortcutTargets(USER, ids, deps);
    await vi.advanceTimersByTimeAsync(50);
    const result = await run;

    expect(Object.fromEntries(result)).toEqual({
      fast_ok: "ok",
      fast_gone: "missing",
      slow_1: "unknown",
      slow_2: "unknown",
      slow_3: "unknown",
      queued_1: "unknown",
      queued_2: "unknown",
      never_started: "unknown",
    });
    // 2 xong ngay + 5 đang bay; id thứ 8 chưa bắt đầu khi hết hạn.
    expect(get).toHaveBeenCalledTimes(7);
    const callsAtDeadline = get.mock.calls.length;
    for (const [, options] of get.mock.calls) expect((options?.signal as AbortSignal).aborted).toBe(true);

    // Kết quả muộn không đổi Map đã trả, không bắt đầu request mới.
    late.resolve({ data: { trashed: true } });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(result.get("slow_1")).toBe("unknown");
    expect(get.mock.calls.length).toBe(callsAtDeadline);
    expect(get.mock.calls.map(([params]) => params.fileId)).not.toContain("never_started");
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", unknown: 6 }, ids);
  });

  it("request reject AbortError khi bị huỷ → vẫn unknown, log TimeoutError một lần", async () => {
    vi.useFakeTimers();
    const { drive } = fakeDrive(((_params: unknown, options?: { signal?: AbortSignal }) =>
      new Promise((_, reject) =>
        options?.signal?.addEventListener("abort", () => reject(namedError("AbortError"))),
      )) as unknown as GetFn);
    const { deps } = fakeDeps(drive, { totalTimeoutMs: 50 });

    const run = checkShortcutTargets(USER, ["a", "b"], deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(run).resolves.toEqual(new Map([["a", "unknown"], ["b", "unknown"]]));
    expectSafeSingleLog({ userId: USER, error: "TimeoutError", unknown: 2 });
  });
});

describe("request bị client bỏ (T066)", () => {
  it("checkShortcutTargets: abort → mọi id unknown, không log", async () => {
    const { drive, get } = fakeDrive(() => new Promise<never>(() => {}));
    const { deps } = fakeDeps(drive);
    const request = new AbortController();

    const pending = withGoogleDeadline(60_000, request.signal, () => checkShortcutTargets(USER, ["a"], deps));
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    request.abort();

    await expect(pending).resolves.toEqual(new Map([["a", "unknown"]]));
    expect(console.error).not.toHaveBeenCalled();
  });
});
