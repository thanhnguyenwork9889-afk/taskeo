import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DriveFileCounts } from "@/shared/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  countDriveFiles: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
const serverModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { countDriveFiles: mocks.countDriveFiles };
});
vi.mock("@/modules/docs/server", serverModule);

import { GET } from "../../api/files/counts/route";
import {
  expectRouteAbort,
  expectRouteDeadline,
  answers,
  googleProbe,
  hangs,
  takes,
} from "@/test/read-route-google-probe";
import { runWithDeadline } from "@/core/google/deadline";

const COUNTS: DriveFileCounts = {
  spaces: { s1: { count: 3, capped: false } },
  projects: { p1: { count: 2, capped: true } },
};

function request(signal?: AbortSignal): Request {
  return new Request("https://taskeo.test/api/files/counts", { signal });
}

async function freshRoute(): Promise<typeof import("../../api/files/counts/route")> {
  vi.resetModules();
  vi.doMock("@/modules/docs/server", serverModule);
  return import("../../api/files/counts/route");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.countDriveFiles.mockResolvedValue({ ok: true, counts: COUNTS });
});

describe("GET /api/files/counts", () => {
  it("chờ connection(), trả 200 { data: counts, error: null } và truyền userId của phiên", async () => {
    const response = await GET(request());
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: COUNTS, error: null });
    expect(mocks.countDriveFiles).toHaveBeenCalledWith("user_1");
  });

  it("không đặt Cache-Control riêng (giống GET /api/files)", async () => {
    const response = await GET(request());
    expect(response.headers.get("cache-control")).toBeNull();
  });

  it("trả 401 khi chưa đăng nhập, không import module server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo, không import module server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request());
    expect(response.status).toBe(503);
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.countDriveFiles).not.toHaveBeenCalled();
  });

  it("trả 403 kèm error.code drive_not_connected", async () => {
    mocks.countDriveFiles.mockResolvedValue({ ok: false, reason: "drive_not_connected" });
    const response = await GET(request());
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.data).toBeNull();
    expect(body.error.code).toBe("drive_not_connected");
  });

  it("trả 502 khi Google lỗi", async () => {
    mocks.countDriveFiles.mockResolvedValue({ ok: false, reason: "drive_error" });
    const response = await GET(request());
    expect(response.status).toBe(502);
    expect((await response.json()).data).toBeNull();
  });

  it("trả 500 chung, không lộ chi tiết khi hàm server ném", async () => {
    mocks.countDriveFiles.mockRejectedValue(new Error("prisma secret"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("prisma secret");
  });
});

describe("GET /api/files/counts — hạn Google", () => {
  function useProbe(probe: ReturnType<typeof googleProbe>): void {
    mocks.countDriveFiles.mockImplementation(async () => ((await probe.run()) ? { ok: true, counts: COUNTS } : { ok: false, reason: "drive_error" }));
  }

  it("hạn tổng 10 s cho mọi bước Google: treo thì 502, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [takes(3_000), hangs, answers]);
    useProbe(probe);
    await expectRouteDeadline(probe, 10_000, () => GET(request()));
  });

  it("client bỏ request: signal của lời gọi Google bị abort, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [hangs, answers]);
    useProbe(probe);
    await expectRouteAbort(probe, (signal) => GET(request(signal)));
  });
});
