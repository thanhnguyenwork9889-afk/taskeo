import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  listAllProjects: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/modules/projects/services/server/projects", () => {
  mocks.serverModuleLoaded();
  return {
    listAllProjects: mocks.listAllProjects,
    MAX_PROJECTS_PER_USER: 1000,
  };
});

import { GET } from "./route";

const PROJECT: Project = {
  id: "pj_1",
  spaceId: "sp_1",
  name: "Ra mắt",
  description: "",
  status: "ACTIVE",
  dueDate: "2026-12-31",
};

const OTHER_SPACE_PROJECT: Project = {
  id: "pj_2",
  spaceId: "sp_2",
  name: "Nội bộ",
  description: "Mô tả",
  status: "DONE",
  dueDate: null,
};

/**
 * Route không nhận query nên `GET` không khai tham số; Next vẫn truyền `Request`.
 * Gọi qua kiểu này để kiểm tham số lạ không làm route trả 400.
 */
const getWithRequest = GET as unknown as (request: Request) => Promise<Response>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
});

/**
 * `GET` nạp lại từ registry module sạch, kèm **đăng ký lại** mock `@/modules/projects/services/server/projects` để factory
 * chạy đúng một lượt cho lần nạp này — `vi.resetModules()` một mình không đủ: factory của
 * `vi.mock` ở đầu file chỉ chạy **một lần** cho cả file, nên lần nạp sau không gọi lại cờ.
 *
 * Hai ca "không nạp `@/modules/projects/services/server/projects`" phải đi qua đây: với `GET` import tĩnh ở đầu file, khẳng
 * định `serverModuleLoaded` chỉ đúng khi hai ca đó chạy **trước** mọi ca nạp thành công
 * (`vi.clearAllMocks()` của `beforeEach` xoá lịch sử gọi) — đổi chỗ chúng xuống dưới là xanh một
 * cách rỗng. Qua `freshGET` thì đúng bất kể thứ tự test (T023 · R10).
 */
async function freshGET(): Promise<() => Promise<Response>> {
  vi.resetModules();
  vi.doMock("@/modules/projects/services/server/projects", () => {
    mocks.serverModuleLoaded();
    return { listAllProjects: mocks.listAllProjects, MAX_PROJECTS_PER_USER: 1000 };
  });
  mocks.serverModuleLoaded.mockClear();
  const route = await import("./route");
  return route.GET;
}

describe("GET /api/projects", () => {
  it("trả 401 khi chưa đăng nhập và không nạp @/modules/projects/services/server/projects", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const response = await (await freshGET())();
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.data).toBeNull();
    expect(typeof body.error.message).toBe("string");
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.listAllProjects).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo / thiếu cấu hình và không nạp Prisma", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const response = await (await freshGET())();
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.listAllProjects).not.toHaveBeenCalled();
  });

  // Chốt hạ cho hai ca trên: cùng cách nạp, nhưng đi hết đường thành công → factory **phải** chạy.
  // Nếu `freshGET` hỏng (vd. không reset được registry) thì ca này đỏ chứ không âm thầm xanh.
  it("nạp @/modules/projects/services/server/projects đúng một lần khi đã đăng nhập", async () => {
    mocks.listAllProjects.mockResolvedValue([]);
    const response = await (await freshGET())();
    expect(response.status).toBe(200);
    expect(mocks.serverModuleLoaded).toHaveBeenCalledTimes(1);
  });

  it("chờ connection() trước khi đọc phiên", async () => {
    mocks.listAllProjects.mockResolvedValue([]);
    await GET();
    expect(mocks.connection).toHaveBeenCalledTimes(1);
  });

  it("trả 200 với mọi dự án của người đang đăng nhập", async () => {
    mocks.listAllProjects.mockResolvedValue([PROJECT, OTHER_SPACE_PROJECT]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [PROJECT, OTHER_SPACE_PROJECT], error: null });
    expect(mocks.listAllProjects).toHaveBeenCalledWith("user_1");
  });

  it("trả 200 với [] khi người dùng chưa có dự án", async () => {
    mocks.listAllProjects.mockResolvedValue([]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [], error: null });
  });

  it("truyền đúng userId của phiên, không nhận id từ client", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_2" });
    mocks.listAllProjects.mockResolvedValue([]);
    await getWithRequest(new Request("http://localhost/api/projects?userId=user_1"));
    expect(mocks.listAllProjects).toHaveBeenCalledWith("user_2");
  });

  it.each([
    ["tham số lạ", "http://localhost/api/projects?x=1"],
    ["tham số gửi lặp", "http://localhost/api/projects?x=1&x=2"],
    ["limit gửi lên", "http://localhost/api/projects?limit=abc"],
  ])("bỏ qua %s và vẫn trả 200", async (_label, url) => {
    mocks.listAllProjects.mockResolvedValue([PROJECT]);
    const response = await getWithRequest(new Request(url));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [PROJECT], error: null });
    expect(mocks.listAllProjects).toHaveBeenCalledWith("user_1");
  });

  it("trả 500 khi đọc phiên lỗi (ví dụ DB của Auth.js hỏng)", async () => {
    mocks.getApiUserId.mockRejectedValue(new Error("session table missing"));
    const response = await GET();
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("session table");
    expect(console.error).toHaveBeenCalled();
  });

  it("trả 500 thông báo chung khi DB lỗi, không lộ message", async () => {
    mocks.listAllProjects.mockRejectedValue(new Error("PrismaClientKnownRequestError: secret table"));
    const response = await GET();
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("Prisma");
    expect(text).not.toContain("secret");
    expect(JSON.parse(text).data).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
