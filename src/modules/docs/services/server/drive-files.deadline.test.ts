// `createFile` với chuỗi thật (kiểm thư mục → tạo file) trong hạn tổng của `POST /api/files` (T066).
// Chỉ giả DB, scope và client Google.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  space: { findFirst: vi.fn(), updateMany: vi.fn() },
  project: { findFirst: vi.fn(), updateMany: vi.fn() },
  files: { get: vi.fn(), create: vi.fn(), update: vi.fn(), list: vi.fn() },
}));

vi.mock("@/core/db", () => ({ prisma: { space: mocks.space, project: mocks.project } }));
vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: vi.fn(async () => true) }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: vi.fn(async () => ({})) }));
vi.mock("googleapis", () => ({ google: { drive: () => ({ files: mocks.files }) } }));

import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { createFile } from "./drive-files";

const ROUTE_MS = GOOGLE_ROUTE_DEADLINE_MS["POST /api/files"];
const INPUT = { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" } as const;
/** Mọi lời gọi Google treo mãi. */
const hang = () => new Promise<never>(() => {});

/** Chạy `createFile` trong hạn `totalMs`; trả kết quả cùng thời điểm (ms) nó kết thúc. */
function start(totalMs: number) {
  const startedAt = performance.now();
  return withGoogleDeadline(totalMs, undefined, () => createFile("user-1", INPUT)).then((result) => ({
    result,
    elapsedMs: performance.now() - startedAt,
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.space.findFirst.mockResolvedValue({ id: "s1", name: "S", driveFolderId: "f-s1" });
  mocks.project.findFirst.mockResolvedValue({ id: "p1", name: "P", driveFolderId: "f-p1" });
  mocks.files.get.mockImplementation(hang);
  mocks.files.create.mockImplementation(hang);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createFile trong hạn tổng của request", () => {
  it("mọi bước treo → drive_error đúng khi hết hạn route, không chạy quá", async () => {
    const pending = start(ROUTE_MS);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({
      result: { ok: false, reason: "drive_error" },
      elapsedMs: 25_000,
    });
    // Hai bước kiểm (10 s mỗi bước, fail-open) rồi tạo file chỉ còn 5 s.
    expect(mocks.files.create).toHaveBeenCalledTimes(1);
    expect(mocks.files.create.mock.calls[0]?.[1].signal.aborted).toBe(true);
  });

  it("hạn hết ở bước kiểm thư mục → không gọi tạo file", async () => {
    const pending = start(15_000);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({ result: { ok: false, reason: "drive_error" }, elapsedMs: 15_000 });
    expect(mocks.files.create).not.toHaveBeenCalled();
  });

  it("còn dưới 3 s sau khi kiểm thư mục → drive_error ngay, không gọi tạo file (R4)", async () => {
    // Hai bước kiểm hết 20 s, còn 2 999 ms.
    const pending = start(22_999);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({ result: { ok: false, reason: "drive_error" }, elapsedMs: 20_000 });
    expect(mocks.files.create).not.toHaveBeenCalled();
  });

  it("còn đúng 3 s → vẫn gọi tạo file (R4)", async () => {
    const pending = start(23_000);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({ result: { ok: false, reason: "drive_error" }, elapsedMs: 23_000 });
    expect(mocks.files.create).toHaveBeenCalledTimes(1);
  });
});
