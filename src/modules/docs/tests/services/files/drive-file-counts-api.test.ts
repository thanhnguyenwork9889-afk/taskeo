import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { DRIVE_FILE_COUNTS_QUERY_KEY, DRIVE_FILES_QUERY_KEY } from "@/shared/constants/query-keys";
import { errorResponse, jsonResponse, stubRoutes } from "@/test/fake-picker";
import {
  DRIVE_FILE_COUNTS_PATH,
  driveFileCountsQueryOptions,
  fetchDriveFileCounts,
} from "../../../services/files/drive-file-counts-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

const OK_DATA = {
  spaces: { s1: { count: 3, capped: false }, s2: { count: 100, capped: true } },
  projects: { p1: { count: 1, capped: false } },
};

const ok = (data: unknown) => jsonResponse({ data, error: null });

describe("fetchDriveFileCounts", () => {
  it("gọi GET /api/files/counts không query và trả đúng dữ liệu", async () => {
    const spy = stubRoutes({ [DRIVE_FILE_COUNTS_PATH]: () => ok(OK_DATA) });

    await expect(fetchDriveFileCounts()).resolves.toEqual(OK_DATA);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toBe("/api/files/counts");
  });

  it("bỏ trường thừa, giữ nguyên bản đồ rỗng", async () => {
    stubRoutes({ [DRIVE_FILE_COUNTS_PATH]: () => ok({ spaces: {}, projects: {}, extra: 1 }) });
    await expect(fetchDriveFileCounts()).resolves.toEqual({ spaces: {}, projects: {} });
  });

  it.each<[string, unknown]>([
    ["thiếu projects", { spaces: {} }],
    ["spaces là mảng", { spaces: [], projects: {} }],
    ["count không phải số", { spaces: { s1: { count: "3", capped: false } }, projects: {} }],
    ["count âm", { spaces: { s1: { count: -1, capped: false } }, projects: {} }],
    ["count không nguyên", { spaces: { s1: { count: 1.5, capped: false } }, projects: {} }],
    ["capped không phải boolean", { spaces: {}, projects: { p1: { count: 1, capped: "yes" } } }],
    ["mục là null", { spaces: { s1: null }, projects: {} }],
    ["data là null", null],
  ])("từ chối dữ liệu sai hình dạng: %s", async (_name, data) => {
    stubRoutes({ [DRIVE_FILE_COUNTS_PATH]: () => ok(data) });

    const error = await fetchDriveFileCounts().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).status).toBe(200);
  });

  it("403 drive_not_connected → lỗi phân loại giữ status + code", async () => {
    stubRoutes({ [DRIVE_FILE_COUNTS_PATH]: () => errorResponse(403, "drive_not_connected") });

    const error = await fetchDriveFileCounts().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect(error).toMatchObject({ status: 403, code: "drive_not_connected" });
  });

  it("401 → lỗi phân loại status 401", async () => {
    stubRoutes({ [DRIVE_FILE_COUNTS_PATH]: () => errorResponse(401, "unauthorized") });
    await expect(fetchDriveFileCounts()).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  });
});

describe("driveFileCountsQueryOptions", () => {
  it("key nằm dưới tiền tố drive-files để invalidate hiện có tự làm mới", () => {
    expect(DRIVE_FILE_COUNTS_QUERY_KEY).toEqual([...DRIVE_FILES_QUERY_KEY, "counts"]);
    expect(driveFileCountsQueryOptions().queryKey).toEqual(["drive-files", "counts"]);
  });

  it("staleTime 60 s", () => {
    expect(driveFileCountsQueryOptions().staleTime).toBe(60_000);
  });

  it("retry: 4xx không thử lại, lỗi mạng / 5xx thử lại 1 lần", () => {
    const retry = driveFileCountsQueryOptions().retry as (count: number, error: unknown) => boolean;
    expect(retry(0, new ApiEnvelopeError("x", 403, "drive_not_connected"))).toBe(false);
    expect(retry(0, new ApiEnvelopeError("x", 502))).toBe(true);
    expect(retry(1, new ApiEnvelopeError("x", 502))).toBe(false);
    expect(retry(0, new TypeError("network"))).toBe(true);
  });
});
