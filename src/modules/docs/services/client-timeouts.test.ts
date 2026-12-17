import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError, isApiTimeoutError } from "@/core/http/api-envelope";
import { API_TIMEOUT_CODE, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { fetchPickerToken, postAttachFile } from "./attach-doc-api";
import { CREATE_DOC_TIMEOUT_CODE, postDriveFile } from "./create-doc-api";
import { driveFileCountsQueryOptions, fetchDriveFileCounts } from "./drive-file-counts-api";
import { fetchDriveFiles, shouldRetryDriveFiles, unlinkDriveFile } from "./drive-files-api";
import { fetchDriveStorage, shouldRetryDriveStorage } from "./drive-storage-api";

// Mọi `fetch` của module docs có hạn chờ đúng bảng `GOOGLE_ROUTE_CLIENT_TIMEOUT_MS` (T066 · P6a).

const T = GOOGLE_ROUTE_CLIENT_TIMEOUT_MS;

type Call = (signal?: AbortSignal) => Promise<unknown>;

const WRITES: [string, number, Call][] = [
  ["POST /api/files", T["POST /api/files"], () => postDriveFile({ name: "A", kind: "doc", spaceId: "s1" })],
  ["POST /api/files/attach", T["POST /api/files/attach"], () => postAttachFile({ driveFileId: "abc", spaceId: "s1" })],
  ["DELETE /api/files/[id]", T["DELETE /api/files/[id]"], () => unlinkDriveFile("s9")],
];

const READS: [string, number, Call][] = [
  ["GET /api/files", T["GET /api/files"], (signal) => fetchDriveFiles({}, signal)],
  ["GET /api/files/counts", T["GET /api/files/counts"], (signal) => fetchDriveFileCounts(signal)],
  ["GET /api/drive/storage", T["GET /api/drive/storage"], (signal) => fetchDriveStorage(signal)],
  ["GET /api/drive/picker-token", T["GET /api/drive/picker-token"], (signal) => fetchPickerToken(signal)],
];

function hang(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal?.aborted) reject(signal.reason);
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

/** `headers`: phản hồi không bao giờ đến. `body`: header đến rồi, đọc body thì treo. */
function stubHanging(stage: "headers" | "body") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (stage === "headers") return hang(init?.signal);
      return { ok: true, status: 200, json: () => hang(init?.signal) } as unknown as Response;
    }),
  );
}

/** Theo dõi promise mà không để lỗi thành unhandled rejection. */
function track(promise: Promise<unknown>) {
  const state: { done: boolean; error?: unknown } = { done: false };
  void promise.then(
    () => Object.assign(state, { done: true }),
    (error: unknown) => Object.assign(state, { done: true, error }),
  );
  return state;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([...READS, ...WRITES])("%s treo", (_route, timeoutMs, call) => {
  it.each(["headers", "body"] as const)("treo ở %s → lỗi quá hạn đúng hạn của bảng, không sớm hơn", async (stage) => {
    stubHanging(stage);
    const state = track(call());

    await vi.advanceTimersByTimeAsync(timeoutMs - 1);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(isApiTimeoutError(state.error)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe.each(READS)("%s bị huỷ", (_route, _timeoutMs, call) => {
  it("signal ngoài abort → lỗi abort gốc, không thành quá hạn", async () => {
    stubHanging("headers");
    const controller = new AbortController();
    const state = track(call(controller.signal));

    controller.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(state.error).toBe(controller.signal.reason);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("quá hạn không tự thử lại", () => {
  const timeout = new ApiEnvelopeError("x", 0, API_TIMEOUT_CODE);

  it("danh sách file, dung lượng, số đếm", () => {
    expect(shouldRetryDriveFiles(0, timeout)).toBe(false);
    expect(shouldRetryDriveStorage(0, timeout)).toBe(false);
    const counts = driveFileCountsQueryOptions().retry as (count: number, error: unknown) => boolean;
    expect(counts(0, timeout)).toBe(false);
  });

  it("CREATE_DOC_TIMEOUT_CODE cùng giá trị với mã quá hạn chung", () => {
    expect(CREATE_DOC_TIMEOUT_CODE).toBe(API_TIMEOUT_CODE);
  });
});
