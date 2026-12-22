import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, provisionSpaceFolder, provisionProjectFolder, checkDriveFolderUsable } = vi.hoisted(() => ({
  db: {
    space: { findFirst: vi.fn(), updateMany: vi.fn() },
    project: { findFirst: vi.fn(), updateMany: vi.fn() },
  },
  provisionSpaceFolder: vi.fn(),
  provisionProjectFolder: vi.fn(),
  checkDriveFolderUsable: vi.fn(),
}));

vi.mock("@/core/db", () => ({ prisma: db }));
vi.mock("@/core/google/drive-provision", () => ({ provisionSpaceFolder, provisionProjectFolder }));
vi.mock("@/core/google/drive-folder-trash", () => ({ checkDriveFolderUsable }));

import { ensureProjectFolderId, ensureSpaceFolderId } from "./drive-folder-sync";

const USER = "user-1";
const LOG = { prefix: "[files]" };
const SPACE = { id: "s1", name: "Không gian", driveFolderId: null as string | null };
const PROJECT = { id: "p1", name: "Dự án", driveFolderId: null as string | null };
const { space, project } = db;

/** Mọi lời gọi Prisma phải lọc theo userId. */
function expectAllWhereHaveUserId(): void {
  for (const mock of [space.findFirst, space.updateMany, project.findFirst, project.updateMany]) {
    for (const [args] of mock.mock.calls) expect(args.where.userId).toBe(USER);
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  checkDriveFolderUsable.mockResolvedValue("ok");
});

/** Thứ tự gọi lần đầu của từng mock phải tăng dần. */
function expectCallOrder(...mocks: { mock: { invocationCallOrder: number[] } }[]): void {
  const orders = mocks.map((mock) => mock.mock.invocationCallOrder[0]);
  for (const order of orders) expect(order).toBeTypeOf("number");
  expect(orders).toEqual([...orders].sort((a, b) => a - b));
}

describe("ensureSpaceFolderId", () => {
  it("đã có driveFolderId, kiểm \"ok\" (còn sống / vừa khôi phục) → id cũ, không provision, không đụng DB", async () => {
    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-space" }, LOG)).toBe("f-space");
    expect(checkDriveFolderUsable).toHaveBeenCalledExactlyOnceWith(USER, "f-space", undefined, { kind: "root" });
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
  });

  it("đã có id, kiểm \"not_connected\" → giữ hành vi cũ: id cũ, không provision, không đụng DB", async () => {
    checkDriveFolderUsable.mockResolvedValue("not_connected");

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-space" }, LOG)).toBe("f-space");
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
  });

  it("đã có id, kiểm \"error\" (lỗi thoáng qua) → fail-open: id cũ, không provision, không đụng DB", async () => {
    checkDriveFolderUsable.mockResolvedValue("error");

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-space" }, LOG)).toBe("f-space");
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
  });

  it("đã có id, thư mục đang trong thùng rác mà khôi phục lỗi (\"restore_failed\") → null: không dùng id cũ, không tạo thư mục mới (T126)", async () => {
    checkDriveFolderUsable.mockResolvedValue("restore_failed");

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-space" }, LOG)).toBeNull();
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
  });

  it("đã có id, kiểm \"gone\" → xoá có điều kiện id cũ, provision, ghi có điều kiện, đọc lại → id mới", async () => {
    checkDriveFolderUsable.mockResolvedValue("gone");
    provisionSpaceFolder.mockResolvedValue("f-new");
    space.updateMany.mockResolvedValue({ count: 1 });
    space.findFirst.mockResolvedValue({ driveFolderId: "f-new" });

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-old" }, LOG)).toBe("f-new");

    expect(space.updateMany.mock.calls).toEqual([
      [{ where: { id: "s1", userId: USER, driveFolderId: "f-old" }, data: { driveFolderId: null } }],
      [{ where: { id: "s1", userId: USER, driveFolderId: null }, data: { driveFolderId: "f-new" } }],
    ]);
    expect(provisionSpaceFolder).toHaveBeenCalledExactlyOnceWith(USER, { id: "s1", name: "Không gian" });
    const [clear, write] = space.updateMany.mock.invocationCallOrder;
    const [provision] = provisionSpaceFolder.mock.invocationCallOrder;
    const [read] = space.findFirst.mock.invocationCallOrder;
    expect(clear).toBeLessThan(provision);
    expect(provision).toBeLessThan(write);
    expect(write).toBeLessThan(read);
    expectAllWhereHaveUserId();
  });

  it("\"gone\" nhưng xoá id cũ lỗi → log an toàn, KHÔNG tạo thư mục, đọc lại vẫn ra id cũ → null (không ném)", async () => {
    checkDriveFolderUsable.mockResolvedValue("gone");
    provisionSpaceFolder.mockResolvedValue("f-new");
    space.updateMany.mockRejectedValueOnce(new Error("SECRET"));
    space.findFirst.mockResolvedValue({ driveFolderId: "f-old" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      // Không xoá được id cũ → không tạo thư mục (sẽ mồ côi) → đọc lại ra id cũ đã mất → null.
      expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-old" }, LOG)).toBeNull();
      expect(provisionSpaceFolder).not.toHaveBeenCalled();
      expect(space.updateMany).toHaveBeenCalledOnce();
      expect(space.findFirst).toHaveBeenCalledOnce();
      expect(log.mock.calls).toEqual([
        ["[files] Không lưu được driveFolderId", { userId: USER, spaceId: "s1", error: "Error" }],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    } finally {
      log.mockRestore();
    }
  });

  it("\"gone\" nhưng request khác đã đổi id trước (xoá 0 dòng) → không tạo thư mục, dùng id request kia ghi (T126)", async () => {
    checkDriveFolderUsable.mockResolvedValue("gone");
    provisionSpaceFolder.mockResolvedValue("f-new");
    space.updateMany.mockResolvedValue({ count: 0 });
    space.findFirst.mockResolvedValue({ driveFolderId: "f-other-request" });

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-old" }, LOG)).toBe("f-other-request");
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(space.updateMany).toHaveBeenCalledOnce();
  });

  it("\"gone\", xoá 0 dòng và id đang lưu vẫn là id cũ → null, không tạo thư mục", async () => {
    checkDriveFolderUsable.mockResolvedValue("gone");
    space.updateMany.mockResolvedValue({ count: 0 });
    space.findFirst.mockResolvedValue({ driveFolderId: "f-old" });

    expect(await ensureSpaceFolderId(USER, { ...SPACE, driveFolderId: "f-old" }, LOG)).toBeNull();
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
  });

  it("chưa có id → không kiểm thư mục", async () => {
    provisionSpaceFolder.mockResolvedValue(null);

    await ensureSpaceFolderId(USER, SPACE, LOG);
    expect(checkDriveFolderUsable).not.toHaveBeenCalled();
  });

  it("null → provision, ghi có điều kiện driveFolderId: null, đọc lại", async () => {
    provisionSpaceFolder.mockResolvedValue("f-space");
    space.updateMany.mockResolvedValue({ count: 1 });
    space.findFirst.mockResolvedValue({ driveFolderId: "f-space" });

    expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBe("f-space");

    expect(provisionSpaceFolder).toHaveBeenCalledWith(USER, { id: "s1", name: "Không gian" });
    expect(space.updateMany).toHaveBeenCalledWith({
      where: { id: "s1", userId: USER, driveFolderId: null },
      data: { driveFolderId: "f-space" },
    });
    expect(space.findFirst).toHaveBeenCalledWith({
      where: { id: "s1", userId: USER },
      select: { driveFolderId: true },
    });
    expect(space.updateMany.mock.invocationCallOrder[0]).toBeLessThan(space.findFirst.mock.invocationCallOrder[0]);
    expectAllWhereHaveUserId();
  });

  it("thua đua (count 0) → dùng id đọc lại", async () => {
    provisionSpaceFolder.mockResolvedValue("f-mine");
    space.updateMany.mockResolvedValue({ count: 0 });
    space.findFirst.mockResolvedValue({ driveFolderId: "winner" });

    expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBe("winner");
  });

  it("provision trả null → null, không ghi, không đọc lại", async () => {
    provisionSpaceFolder.mockResolvedValue(null);

    expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBeNull();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
  });

  it("ghi lỗi → log an toàn (tiền tố + context), không ném, vẫn đọc lại", async () => {
    provisionSpaceFolder.mockResolvedValue("f-mine");
    space.updateMany.mockRejectedValue(new Error("SECRET"));
    space.findFirst.mockResolvedValue({ driveFolderId: "winner" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await ensureSpaceFolderId(USER, SPACE, { prefix: "[projects]", context: { projectId: "new" } });
      expect(result).toBe("winner");
      expect(log.mock.calls).toEqual([
        ["[projects] Không lưu được driveFolderId", { userId: USER, spaceId: "s1", projectId: "new", error: "Error" }],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    } finally {
      log.mockRestore();
    }
  });

  it("đọc lại lỗi → null, log không lộ message", async () => {
    provisionSpaceFolder.mockResolvedValue("f-space");
    space.updateMany.mockResolvedValue({ count: 1 });
    space.findFirst.mockRejectedValue("SECRET");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBeNull();
      expect(log.mock.calls).toEqual([
        ["[files] Không đọc lại được driveFolderId của không gian", { userId: USER, spaceId: "s1", error: "unknown" }],
      ]);
    } finally {
      log.mockRestore();
    }
  });

  it("đọc lại null (không gian bị xoá) hoặc vẫn null → null", async () => {
    provisionSpaceFolder.mockResolvedValue("f-space");
    space.updateMany.mockResolvedValue({ count: 0 });
    space.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ driveFolderId: null });

    expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBeNull();
    expect(await ensureSpaceFolderId(USER, SPACE, LOG)).toBeNull();
  });
});

describe("ensureProjectFolderId", () => {
  const SPACE_WITH_FOLDER = { ...SPACE, driveFolderId: "f-space" };

  const PROJECT_WITH_FOLDER = { ...PROJECT, driveFolderId: "f-project" };

  it("dự án đã có id, cả hai kiểm \"ok\" → id cũ; kiểm thư mục không gian TRƯỚC thư mục dự án", async () => {
    const result = await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG);
    expect(result).toBe("f-project");
    // T085: thư mục không gian phải về lại gốc "Taskeo", thư mục dự án về lại thư mục không gian.
    expect(checkDriveFolderUsable.mock.calls).toEqual([
      [USER, "f-space", undefined, { kind: "root" }],
      [USER, "f-project", undefined, { kind: "folder", id: "f-space" }],
    ]);
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it("không gian kiểm \"error\" → dùng id không gian cũ rồi kiểm tiếp thư mục dự án", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("error").mockResolvedValueOnce("ok");

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project",
    );
    // T085: thư mục không gian phải về lại gốc "Taskeo", thư mục dự án về lại thư mục không gian.
    expect(checkDriveFolderUsable.mock.calls).toEqual([
      [USER, "f-space", undefined, { kind: "root" }],
      [USER, "f-project", undefined, { kind: "folder", id: "f-space" }],
    ]);
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(space.updateMany).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it("không gian kiểm \"error\", dự án \"gone\" → tạo lại thư mục dự án trong thư mục không gian cũ", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("error").mockResolvedValueOnce("gone");
    provisionProjectFolder.mockResolvedValue("f-project-new");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project-new" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project-new",
    );
    expect(provisionProjectFolder.mock.calls[0][1].parentFolderId).toBe("f-space");
    expect(provisionSpaceFolder).not.toHaveBeenCalled();
  });

  it("dự án đã có id, không gian chưa có thư mục và tạo bù thất bại → null, không kiểm dự án", async () => {
    provisionSpaceFolder.mockResolvedValue(null);

    expect(await ensureProjectFolderId(USER, { space: SPACE, project: PROJECT_WITH_FOLDER }, LOG)).toBeNull();
    expect(checkDriveFolderUsable).not.toHaveBeenCalled();
    expect(provisionProjectFolder).not.toHaveBeenCalled();
  });

  it("dự án đã có id, kiểm dự án \"not_connected\" → id cũ, không provision", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("not_connected");

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project",
    );
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it("dự án đã có id, kiểm dự án \"error\" → fail-open: id cũ, không provision, không đụng DB", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("error");

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project",
    );
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
  });

  it("dự án \"restore_failed\" → null, không provision, không đụng DB (T126)", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("restore_failed");

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBeNull();
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it("dự án \"gone\" → xoá có điều kiện id cũ, provision trong thư mục không gian, ghi có điều kiện, đọc lại", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("gone");
    provisionProjectFolder.mockResolvedValue("f-project-new");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project-new" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project-new",
    );

    expect(project.updateMany.mock.calls).toEqual([
      [{ where: { id: "p1", userId: USER, driveFolderId: "f-project" }, data: { driveFolderId: null } }],
      [{ where: { id: "p1", userId: USER, driveFolderId: null }, data: { driveFolderId: "f-project-new" } }],
    ]);
    expect(provisionProjectFolder).toHaveBeenCalledExactlyOnceWith(USER, {
      spaceId: "s1",
      parentFolderId: "f-space",
      project: { id: "p1", name: "Dự án" },
    });
    const [clear, write] = project.updateMany.mock.invocationCallOrder;
    const [provision] = provisionProjectFolder.mock.invocationCallOrder;
    const [read] = project.findFirst.mock.invocationCallOrder;
    expect(clear).toBeLessThan(provision);
    expect(provision).toBeLessThan(write);
    expect(write).toBeLessThan(read);
    expect(space.updateMany).not.toHaveBeenCalled();
    expectAllWhereHaveUserId();
  });

  it("dự án \"gone\", xoá 0 dòng vì request khác đã đổi id → không tạo thư mục, dùng id request kia ghi (T126)", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("gone");
    project.updateMany.mockResolvedValue({ count: 0 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-other-request" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-other-request",
    );
    expect(provisionProjectFolder).not.toHaveBeenCalled();
  });

  it("dự án \"gone\" nhưng xoá id cũ lỗi → KHÔNG tạo thư mục, đọc lại vẫn ra id cũ → null", async () => {
    checkDriveFolderUsable.mockResolvedValueOnce("ok").mockResolvedValueOnce("gone");
    provisionProjectFolder.mockResolvedValue("f-project-new");
    project.updateMany.mockRejectedValueOnce(new Error("SECRET"));
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(
        await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG),
      ).toBeNull();
      expect(provisionProjectFolder).not.toHaveBeenCalled();
      expect(project.findFirst).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    } finally {
      log.mockRestore();
    }
  });

  it("cả không gian và dự án \"gone\" → tạo lại thư mục không gian trước, dự án nằm trong thư mục mới", async () => {
    checkDriveFolderUsable.mockResolvedValue("gone");
    provisionSpaceFolder.mockResolvedValue("f-space-new");
    space.updateMany.mockResolvedValue({ count: 1 });
    space.findFirst.mockResolvedValue({ driveFolderId: "f-space-new" });
    provisionProjectFolder.mockResolvedValue("f-project-new");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project-new" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT_WITH_FOLDER }, LOG)).toBe(
      "f-project-new",
    );
    expect(provisionProjectFolder.mock.calls[0][1].parentFolderId).toBe("f-space-new");
    expectCallOrder(space.findFirst, project.updateMany);
    expectAllWhereHaveUserId();
  });

  it("không gian có thư mục → provision dự án trong đó, ghi có điều kiện, đọc lại", async () => {
    provisionProjectFolder.mockResolvedValue("f-project");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT }, LOG)).toBe("f-project");

    expect(provisionSpaceFolder).not.toHaveBeenCalled();
    expect(provisionProjectFolder).toHaveBeenCalledWith(USER, {
      spaceId: "s1",
      parentFolderId: "f-space",
      project: { id: "p1", name: "Dự án" },
    });
    expect(project.updateMany).toHaveBeenCalledWith({
      where: { id: "p1", userId: USER, driveFolderId: null },
      data: { driveFolderId: "f-project" },
    });
    expect(project.findFirst).toHaveBeenCalledWith({
      where: { id: "p1", userId: USER },
      select: { driveFolderId: true },
    });
    expectAllWhereHaveUserId();
  });

  it("không gian chưa có thư mục → tạo thư mục không gian trước rồi dự án (trong id đọc lại)", async () => {
    provisionSpaceFolder.mockResolvedValue("f-mine");
    space.updateMany.mockResolvedValue({ count: 0 });
    space.findFirst.mockResolvedValue({ driveFolderId: "winner" });
    provisionProjectFolder.mockResolvedValue("f-project");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockResolvedValue({ driveFolderId: "f-project" });

    expect(await ensureProjectFolderId(USER, { space: SPACE, project: PROJECT }, LOG)).toBe("f-project");

    expect(space.findFirst.mock.invocationCallOrder[0]).toBeLessThan(
      provisionProjectFolder.mock.invocationCallOrder[0],
    );
    expect(provisionProjectFolder.mock.calls[0][1].parentFolderId).toBe("winner");
    expectAllWhereHaveUserId();
  });

  it("không lấy được thư mục không gian → null, không provision dự án", async () => {
    provisionSpaceFolder.mockResolvedValue(null);

    expect(await ensureProjectFolderId(USER, { space: SPACE, project: PROJECT }, LOG)).toBeNull();
    expect(provisionProjectFolder).not.toHaveBeenCalled();
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it("provision dự án null → null, không ghi", async () => {
    provisionProjectFolder.mockResolvedValue(null);

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT }, LOG)).toBeNull();
    expect(project.updateMany).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
  });

  it("thua đua (count 0) → dùng id dự án đọc lại", async () => {
    provisionProjectFolder.mockResolvedValue("f-mine");
    project.updateMany.mockResolvedValue({ count: 0 });
    project.findFirst.mockResolvedValue({ driveFolderId: "winner" });

    expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT }, LOG)).toBe("winner");
  });

  it("ghi lỗi → log an toàn có projectId, không ném, vẫn đọc lại", async () => {
    provisionProjectFolder.mockResolvedValue("f-project");
    project.updateMany.mockRejectedValue(Object.assign(new Error("SECRET"), { name: "PrismaClientKnownRequestError" }));
    project.findFirst.mockResolvedValue({ driveFolderId: null });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT }, LOG)).toBeNull();
      expect(log.mock.calls).toEqual([
        [
          "[files] Không lưu được driveFolderId",
          { userId: USER, spaceId: "s1", projectId: "p1", error: "PrismaClientKnownRequestError" },
        ],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    } finally {
      log.mockRestore();
    }
  });

  it("đọc lại dự án lỗi → null, log an toàn", async () => {
    provisionProjectFolder.mockResolvedValue("f-project");
    project.updateMany.mockResolvedValue({ count: 1 });
    project.findFirst.mockRejectedValue(new Error("SECRET"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await ensureProjectFolderId(USER, { space: SPACE_WITH_FOLDER, project: PROJECT }, LOG)).toBeNull();
      expect(log.mock.calls).toEqual([
        [
          "[files] Không đọc lại được driveFolderId của dự án",
          { userId: USER, spaceId: "s1", projectId: "p1", error: "Error" },
        ],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    } finally {
      log.mockRestore();
    }
  });
});
