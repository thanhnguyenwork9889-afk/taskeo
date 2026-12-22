import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDriveFilesQuery,
  DOC_KIND_MIME,
  DRIVE_PARENTS_PER_QUERY,
  DRIVE_SHORTCUT_MIME,
  toDriveFileName,
  type RawDriveFile,
} from "@/shared/utils/drive-files";
import { FILE_LIST_MAX } from "@/shared/schemas/validation";
import { runWithDeadline, withGoogleDeadline } from "@/core/google/deadline";

const db = vi.hoisted(() => ({
  space: { findMany: vi.fn(), findFirst: vi.fn() },
  project: { findFirst: vi.fn() },
}));

vi.mock("@/core/db", () => ({ prisma: db }));

const listDriveFiles = vi.hoisted(() => vi.fn());

vi.mock("@/modules/docs/services/server/google-drive-files", () => ({ listDriveFiles, createDriveFile: vi.fn() }));
const checkShortcutTargets = vi.hoisted(() => vi.fn());
const unlinkDriveShortcut = vi.hoisted(() => vi.fn());

// Module thật nạp googleapis; test chỉ cần biết hàm mặc định có được gọi không.
vi.mock("@/modules/docs/services/server/drive-shortcut-targets", () => ({ checkShortcutTargets }));
vi.mock("@/modules/docs/services/server/drive-shortcuts", () => ({ attachDriveShortcut: vi.fn(), unlinkDriveShortcut }));
vi.mock("@/core/google/drive-provision", () => ({
  provisionSpaceFolder: vi.fn(),
  provisionProjectFolder: vi.fn(),
}));
// Kiểm thư mục đã lưu (T036): mặc định còn dùng được. `vi.fn(impl)` giữ impl sau `resetAllMocks`.
vi.mock("@/core/google/drive-folder-trash", () => ({
  checkDriveFolderUsable: vi.fn(async () => "ok"),
}));

import {
  attachFile,
  createFile,
  listFiles,
  parentBlocks,
  parentQueries,
  unlinkFile,
  type AttachFileDeps,
  type CreateFileDeps,
  type UnlinkFileDeps,
} from "./drive-files";

const USER = "user-1";
const { space, project } = db;

interface ProjectRow {
  id: string;
  name: string;
  driveFolderId: string | null;
}

interface SpaceRow extends ProjectRow {
  projects: ProjectRow[];
}

const SPACES: SpaceRow[] = [
  {
    id: "s1",
    name: "Công việc",
    driveFolderId: "f-s1",
    projects: [
      { id: "p1", name: "Website", driveFolderId: "f-p1" },
      { id: "p2", name: "Chưa có thư mục", driveFolderId: null },
    ],
  },
  { id: "s2", name: "Cá nhân", driveFolderId: "f-s2", projects: [] },
  { id: "s3", name: "Không thư mục", driveFolderId: null, projects: [{ id: "p3", name: "Trống", driveFolderId: null }] },
];

function raw(id: string, parent: string, modifiedTime: string, overrides: Partial<RawDriveFile> = {}): RawDriveFile {
  return {
    id,
    name: `File ${id}`,
    mimeType: DOC_KIND_MIME.doc,
    modifiedTime,
    webViewLink: `https://docs.google.com/document/d/${id}/edit`,
    parents: [parent],
    ...overrides,
  };
}

/** Dữ liệu DB giả của user; các mock Prisma bên dưới đọc từ đây. */
let fixture: SpaceRow[] = SPACES;

beforeEach(() => {
  vi.resetAllMocks();
  fixture = SPACES;
  space.findMany.mockImplementation(async () => fixture);
  space.findFirst.mockImplementation(
    async ({ where }: { where: { id: string } }) => fixture.find((row) => row.id === where.id) ?? null,
  );
  project.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => {
    for (const row of fixture) {
      const found = row.projects.find((item) => item.id === where.id);
      if (found) return { ...found, space: { id: row.id, name: row.name } };
    }
    return null;
  });
  listDriveFiles.mockResolvedValue({ status: "ok", files: [] });
  checkShortcutTargets.mockResolvedValue(new Map());
});

const PROJECT_SELECT = { id: true, name: true, driveFolderId: true };
const SCOPED_PROJECTS = { where: { userId: USER }, take: expect.any(Number), select: PROJECT_SELECT };

describe("parentBlocks / parentQueries", () => {
  const ids = Array.from({ length: DRIVE_PARENTS_PER_QUERY + 2 }, (_, i) => `f${i}`);
  const index = new Map(ids.map((id) => [id, null]));

  it("mỗi khối có q dựng đúng từ parentIds của nó, theo thứ tự index", () => {
    const blocks = parentBlocks(index, "doc");
    expect(blocks.map((b) => b.parentIds)).toEqual([ids.slice(0, DRIVE_PARENTS_PER_QUERY), ids.slice(DRIVE_PARENTS_PER_QUERY)]);
    for (const block of blocks) {
      expect(block.q).toBe(buildDriveFilesQuery({ kind: "doc", parentIds: block.parentIds }));
    }
  });

  it("parentQueries trả đúng q của parentBlocks; index rỗng → không khối", () => {
    expect(parentQueries(index)).toEqual(parentBlocks(index).map((b) => b.q));
    expect(parentBlocks(new Map())).toEqual([]);
  });
});

describe("listFiles — truy vấn DB", () => {
  it("không lọc: một truy vấn không gian + dự án lọc theo userId, có take", async () => {
    await listFiles(USER, { limit: 20 });

    expect(space.findMany).toHaveBeenCalledTimes(1);
    expect(space.findFirst).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
    const args = space.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: USER });
    expect(args.take).toBeGreaterThan(0);
    expect(args.select).toEqual({
      id: true,
      name: true,
      driveFolderId: true,
      projects: SCOPED_PROJECTS,
    });
  });

  it("lọc spaceId: chỉ một space.findFirst theo id + userId, không nạp mọi không gian", async () => {
    await listFiles(USER, { spaceId: "s1", limit: 20 });

    expect(space.findMany).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(space.findFirst).toHaveBeenCalledTimes(1);
    expect(space.findFirst).toHaveBeenCalledWith({
      where: { id: "s1", userId: USER },
      select: { ...PROJECT_SELECT, projects: SCOPED_PROJECTS },
    });
  });

  it("lọc projectId: chỉ một project.findFirst theo id + userId (cả không gian), không nạp không gian", async () => {
    await listFiles(USER, { projectId: "p1", limit: 20 });

    expect(space.findMany).not.toHaveBeenCalled();
    expect(space.findFirst).not.toHaveBeenCalled();
    expect(project.findFirst).toHaveBeenCalledTimes(1);
    expect(project.findFirst).toHaveBeenCalledWith({
      where: { id: "p1", userId: USER, space: { userId: USER } },
      select: { ...PROJECT_SELECT, space: { select: { id: true, name: true } } },
    });
  });

  it("có cả projectId và spaceId: projectId được ưu tiên như trước", async () => {
    await listFiles(USER, { projectId: "p1", spaceId: "s2", limit: 5 });

    expect(space.findFirst).not.toHaveBeenCalled();
    expect(listDriveFiles).toHaveBeenCalledWith(USER, [buildDriveFilesQuery({ parentIds: ["f-p1"] })], 5);
  });
});

describe("listFiles — không lọc (gần đây)", () => {
  it("một q không có parents, pageSize = FILE_LIST_MAX", async () => {
    await listFiles(USER, { limit: 4 });

    expect(listDriveFiles).toHaveBeenCalledTimes(1);
    expect(listDriveFiles).toHaveBeenCalledWith(USER, [buildDriveFilesQuery({})], FILE_LIST_MAX);
    expect(listDriveFiles.mock.calls[0][1][0]).not.toContain("in parents");
  });

  it("before (T084): mỗi q thêm điều kiện modifiedTime, có phạm vi hay không", async () => {
    const before = "2026-12-01T03:00:00.000Z";
    await listFiles(USER, { limit: 4, before });
    expect(listDriveFiles).toHaveBeenLastCalledWith(USER, [buildDriveFilesQuery({ modifiedBefore: before })], FILE_LIST_MAX);

    await listFiles(USER, { projectId: "p1", limit: 5, before });
    expect(listDriveFiles).toHaveBeenLastCalledWith(
      USER,
      [buildDriveFilesQuery({ parentIds: ["f-p1"], modifiedBefore: before })],
      5,
    );
    expect(listDriveFiles.mock.calls.at(-1)?.[1][0]).toContain(`modifiedTime < '${before}'`);
  });

  it("chỉ giữ file trong thư mục của user, mới nhất trước, cắt theo limit", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        raw("a", "f-s1", "2026-11-20T00:00:00.000Z"),
        raw("outside", "f-other", "2026-11-27T00:00:00.000Z"),
        raw("b", "f-p1", "2026-11-26T00:00:00.000Z"),
        raw("c", "f-s2", "2026-11-25T00:00:00.000Z"),
        raw("d", "f-s2", "2026-11-01T00:00:00.000Z"),
      ],
    });

    const result = await listFiles(USER, { limit: 3 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.files.map((file) => file.id)).toEqual(["b", "c", "a"]);
    expect(result.files[0]).toEqual({
      id: "b",
      name: "File b",
      kind: "doc",
      url: "https://docs.google.com/document/d/b/edit",
      modifiedAt: "2026-11-26T00:00:00.000Z",
      spaceId: "s1",
      spaceName: "Công việc",
      projectId: "p1",
      projectName: "Website",
      shortcut: false,
    });
  });

  it("user chưa có thư mục nào → [] và không gọi Drive", async () => {
    fixture = [SPACES[2]];

    await expect(listFiles(USER, { limit: 20 })).resolves.toEqual({ ok: true, files: [] });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });

  it("user chưa có không gian nào → [] và không gọi Drive", async () => {
    fixture = [];

    await expect(listFiles(USER, { limit: 20 })).resolves.toEqual({ ok: true, files: [] });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });

  it("truyền kind vào q", async () => {
    await listFiles(USER, { kind: "sheet", limit: 20 });

    const [q] = listDriveFiles.mock.calls[0][1];
    expect(q).toBe(buildDriveFilesQuery({ kind: "sheet" }));
    expect(q).toContain(DOC_KIND_MIME.sheet);
    expect(q).not.toContain(DOC_KIND_MIME.doc);
  });
});

describe("listFiles — lọc spaceId", () => {
  it("q gồm thư mục không gian và thư mục dự án con, pageSize = limit", async () => {
    await listFiles(USER, { spaceId: "s1", kind: "slide", limit: 7 });

    expect(listDriveFiles).toHaveBeenCalledWith(
      USER,
      [buildDriveFilesQuery({ kind: "slide", parentIds: ["f-s1", "f-p1"] })],
      7,
    );
  });

  it("chỉ trả file trong phạm vi không gian (bỏ file của không gian khác)", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        raw("x", "f-s2", "2026-11-27T00:00:00.000Z"),
        raw("a", "f-s1", "2026-11-20T00:00:00.000Z"),
        raw("b", "f-p1", "2026-11-26T00:00:00.000Z"),
      ],
    });

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 });

    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.files.map((file) => [file.id, file.projectId])).toEqual([
      ["b", "p1"],
      ["a", null],
    ]);
  });

  it("chia khối khi hơn DRIVE_PARENTS_PER_QUERY thư mục và gộp, khử trùng kết quả", async () => {
    const projects = Array.from({ length: 45 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, driveFolderId: `f-p${i}` }));
    fixture = [{ id: "big", name: "Lớn", driveFolderId: "f-big", projects }];
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        raw("a", "f-p1", "2026-11-20T00:00:00.000Z"),
        raw("b", "f-p44", "2026-11-26T00:00:00.000Z"),
        raw("a", "f-p1", "2026-11-20T00:00:00.000Z"),
      ],
    });

    const result = await listFiles(USER, { spaceId: "big", limit: 10 });

    const folders = ["f-big", ...projects.map((project) => project.driveFolderId)];
    expect(listDriveFiles).toHaveBeenCalledTimes(1);
    expect(listDriveFiles).toHaveBeenCalledWith(
      USER,
      [
        buildDriveFilesQuery({ parentIds: folders.slice(0, DRIVE_PARENTS_PER_QUERY) }),
        buildDriveFilesQuery({ parentIds: folders.slice(DRIVE_PARENTS_PER_QUERY) }),
      ],
      10,
    );
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.files.map((file) => file.id)).toEqual(["b", "a"]);
  });

  it("không gian không có thư mục nào → [] và không gọi Drive", async () => {
    await expect(listFiles(USER, { spaceId: "s3", limit: 20 })).resolves.toEqual({ ok: true, files: [] });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });

  it("không gian của user khác → not_found, không gọi Drive", async () => {
    await expect(listFiles(USER, { spaceId: "s-other", limit: 20 })).resolves.toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });
});

describe("listFiles — lọc projectId", () => {
  it("q chỉ gồm thư mục dự án, pageSize = limit", async () => {
    await listFiles(USER, { projectId: "p1", kind: "doc", limit: 5 });

    expect(listDriveFiles).toHaveBeenCalledWith(USER, [buildDriveFilesQuery({ kind: "doc", parentIds: ["f-p1"] })], 5);
  });

  it("file nằm thẳng trong thư mục không gian không lọt vào kết quả của dự án", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [raw("s", "f-s1", "2026-11-27T00:00:00.000Z"), raw("p", "f-p1", "2026-11-26T00:00:00.000Z")],
    });

    const result = await listFiles(USER, { projectId: "p1", limit: 20 });

    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(result.files.map((file) => file.id)).toEqual(["p"]);
      expect(result.files[0]).toMatchObject({ spaceId: "s1", projectId: "p1", projectName: "Website" });
    }
  });

  it("dự án chưa có driveFolderId → [] và không gọi Drive", async () => {
    await expect(listFiles(USER, { projectId: "p2", limit: 20 })).resolves.toEqual({ ok: true, files: [] });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });

  it("dự án của user khác → not_found, không gọi Drive", async () => {
    await expect(listFiles(USER, { projectId: "p-other", limit: 20 })).resolves.toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(listDriveFiles).not.toHaveBeenCalled();
  });
});

describe("listFiles — lọc lại kind sau ánh xạ", () => {
  function shortcut(id: string, parent: string, targetMime: string): RawDriveFile {
    return raw(id, parent, "2026-11-26T00:00:00.000Z", {
      mimeType: DRIVE_SHORTCUT_MIME,
      webViewLink: null,
      shortcutDetails: { targetId: `target-${id}-0000`, targetMimeType: targetMime },
    });
  }

  it("lối tắt có appProperties lệch với đích bị bỏ khi lọc kind", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        shortcut("sc-sheet", "f-s1", DOC_KIND_MIME.sheet),
        shortcut("sc-doc", "f-s1", DOC_KIND_MIME.doc),
        raw("plain-doc", "f-s1", "2026-11-20T00:00:00.000Z"),
      ],
    });

    const result = await listFiles(USER, { spaceId: "s1", kind: "doc", limit: 20 });

    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.files.map((file) => [file.id, file.kind, file.shortcut])).toEqual([
      ["sc-doc", "doc", true],
      ["plain-doc", "doc", false],
    ]);
  });

  it("không có kind → giữ mọi loại", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [shortcut("sc-sheet", "f-s1", DOC_KIND_MIME.sheet), raw("plain-doc", "f-s1", "2026-11-20T00:00:00.000Z")],
    });

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 });

    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.files.map((file) => file.id)).toEqual(["sc-sheet", "plain-doc"]);
  });
});

describe("listFiles — kết quả Drive", () => {
  it("not_connected → drive_not_connected", async () => {
    listDriveFiles.mockResolvedValue({ status: "not_connected" });

    await expect(listFiles(USER, { limit: 20 })).resolves.toEqual({ ok: false, reason: "drive_not_connected" });
  });

  it("error → drive_error", async () => {
    listDriveFiles.mockResolvedValue({ status: "error" });

    await expect(listFiles(USER, { spaceId: "s1", limit: 20 })).resolves.toEqual({ ok: false, reason: "drive_error" });
  });

  it("dùng deps truyền vào thay cho listDriveFiles mặc định", async () => {
    const custom = vi.fn().mockResolvedValue({ status: "ok", files: [raw("a", "f-s2", "2026-11-20T00:00:00.000Z")] });

    const result = await listFiles(USER, { spaceId: "s2", limit: 20 }, { listDriveFiles: custom });

    expect(custom).toHaveBeenCalledTimes(1);
    expect(listDriveFiles).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, files: [{ id: "a", spaceId: "s2", projectId: null }] });
  });
});

/**
 * `ensure*` giả như bản thật khi thư mục đã lưu còn dùng được: trả id đã lưu, chưa có → id mới.
 * Ca thùng rác / đã mất ghi đè bằng `mockResolvedValue`.
 */
function passthroughEnsure(): Pick<CreateFileDeps, "ensureSpaceFolderId" | "ensureProjectFolderId"> {
  return {
    ensureSpaceFolderId: vi.fn<CreateFileDeps["ensureSpaceFolderId"]>(
      async (_userId, target) => target.driveFolderId ?? "f-new-space",
    ),
    ensureProjectFolderId: vi.fn<CreateFileDeps["ensureProjectFolderId"]>(
      async (_userId, target) => target.project.driveFolderId ?? "f-new-project",
    ),
  };
}

describe("createFile", () => {
  const NOW = new Date("2026-11-27T08:00:00.000Z");
  const SPACE_ROW = { id: "s1", name: "Công việc", driveFolderId: "f-s1" };
  const PROJECT_ROW = { id: "p1", name: "Website", driveFolderId: "f-p1" };
  const SELECT = { id: true, name: true, driveFolderId: true };
  const LOG = { prefix: "[files]" };

  function created(overrides: Partial<RawDriveFile> = {}): RawDriveFile {
    return {
      id: "new-1",
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.sheet,
      modifiedTime: "2026-11-27T07:59:00.000Z",
      webViewLink: "https://docs.google.com/spreadsheets/d/new-1/edit",
      parents: ["f-s1"],
      ...overrides,
    };
  }

  function driveOk(overrides: Partial<RawDriveFile> = {}) {
    return vi.fn().mockResolvedValue({ status: "ok", file: created(overrides) });
  }

  function makeDeps(overrides: Partial<CreateFileDeps> = {}) {
    return {
      createDriveFile: driveOk(),
      hasDriveScope: vi.fn().mockResolvedValue(true),
      ...passthroughEnsure(),
      now: () => NOW,
      ...overrides,
    } satisfies CreateFileDeps;
  }

  beforeEach(() => {
    space.findFirst.mockResolvedValue(SPACE_ROW);
    project.findFirst.mockResolvedValue(PROJECT_ROW);
  });

  it("không gian của user khác → not_found, truy vấn lọc userId, không gọi Drive", async () => {
    space.findFirst.mockResolvedValue(null);
    const deps = makeDeps();

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s-other" }, deps);

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(space.findFirst).toHaveBeenCalledWith({ where: { id: "s-other", userId: USER }, select: SELECT });
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(deps.hasDriveScope).not.toHaveBeenCalled();
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("dự án không thuộc spaceId → not_found (where có userId + spaceId), không gọi Drive", async () => {
    project.findFirst.mockResolvedValue(null);
    const deps = makeDeps();

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p9" }, deps);

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(project.findFirst).toHaveBeenCalledWith({
      where: { id: "p9", userId: USER, spaceId: "s1" },
      select: SELECT,
    });
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("không có projectId → tạo trong thư mục không gian, tên chuẩn hoá, DriveFileItem đầy đủ", async () => {
    const deps = makeDeps();
    const rawName = "Kế\u0007 hoạch";

    const result = await createFile(USER, { name: rawName, kind: "sheet", spaceId: "s1" }, deps);

    expect(project.findFirst).not.toHaveBeenCalled();
    expect(deps.hasDriveScope).toHaveBeenCalledWith(USER);
    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, SPACE_ROW, LOG);
    expect(deps.ensureProjectFolderId).not.toHaveBeenCalled();
    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, {
      name: toDriveFileName(rawName),
      kind: "sheet",
      parentId: "f-s1",
    });
    expect(result).toEqual({
      ok: true,
      file: {
        id: "new-1",
        name: "Kế hoạch",
        kind: "sheet",
        url: "https://docs.google.com/spreadsheets/d/new-1/edit",
        modifiedAt: "2026-11-27T07:59:00.000Z",
        spaceId: "s1",
        spaceName: "Công việc",
        projectId: null,
        projectName: null,
        shortcut: false,
      },
    });
  });

  it("có projectId → parentId là thư mục dự án, DriveFileItem có projectName", async () => {
    const url = "https://docs.google.com/presentation/d/new-1/edit";
    const deps = makeDeps({
      createDriveFile: driveOk({ mimeType: DOC_KIND_MIME.slide, parents: ["f-p1"], webViewLink: url }),
    });

    const result = await createFile(USER, { name: "Trình bày", kind: "slide", spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, { name: "Trình bày", kind: "slide", parentId: "f-p1" });
    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(USER, { space: SPACE_ROW, project: PROJECT_ROW }, LOG);
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      file: { kind: "slide", url, spaceId: "s1", spaceName: "Công việc", projectId: "p1", projectName: "Website" },
    });
  });

  it("thư mục không gian null → kiểm scope, ensureSpaceFolderId rồi tạo file với id mới", async () => {
    space.findFirst.mockResolvedValue({ ...SPACE_ROW, driveFolderId: null });
    const deps = makeDeps({ createDriveFile: driveOk({ parents: ["f-new-space"] }) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps);

    expect(deps.hasDriveScope).toHaveBeenCalledWith(USER);
    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, { ...SPACE_ROW, driveFolderId: null }, LOG);
    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, { name: "A", kind: "doc", parentId: "f-new-space" });
    expect(result).toMatchObject({ ok: true, file: { spaceId: "s1", spaceName: "Công việc", projectId: null } });
  });

  it("thư mục dự án null → ensureProjectFolderId (kèm không gian) rồi tạo file với id mới", async () => {
    project.findFirst.mockResolvedValue({ ...PROJECT_ROW, driveFolderId: null });
    const deps = makeDeps({ createDriveFile: driveOk({ parents: ["f-new-project"] }) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(
      USER,
      { space: SPACE_ROW, project: { ...PROJECT_ROW, driveFolderId: null } },
      LOG,
    );
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, { name: "A", kind: "doc", parentId: "f-new-project" });
    expect(result).toMatchObject({ ok: true, file: { projectId: "p1", projectName: "Website" } });
  });

  it("tạo bù thư mục không gian trả null → drive_error, không gọi createDriveFile", async () => {
    space.findFirst.mockResolvedValue({ ...SPACE_ROW, driveFolderId: null });
    const deps = makeDeps({ ensureSpaceFolderId: vi.fn().mockResolvedValue(null) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_error" });
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("tạo bù thư mục dự án trả null → drive_error, không gọi createDriveFile", async () => {
    project.findFirst.mockResolvedValue({ ...PROJECT_ROW, driveFolderId: null });
    const deps = makeDeps({ ensureProjectFolderId: vi.fn().mockResolvedValue(null) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_error" });
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("chưa có scope khi cần tạo bù → drive_not_connected, không gọi ensure / createDriveFile", async () => {
    project.findFirst.mockResolvedValue({ ...PROJECT_ROW, driveFolderId: null });
    const deps = makeDeps({ hasDriveScope: vi.fn().mockResolvedValue(false) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(deps.ensureProjectFolderId).not.toHaveBeenCalled();
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("thư mục không gian đã lưu nhưng đã mất → ensureSpaceFolderId tạo bù, file vào id mới (T036)", async () => {
    const deps = makeDeps({
      ensureSpaceFolderId: vi.fn().mockResolvedValue("f-recreated-space"),
      createDriveFile: driveOk({ parents: ["f-recreated-space"] }),
    });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps);

    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, SPACE_ROW, LOG);
    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, { name: "A", kind: "doc", parentId: "f-recreated-space" });
    expect(result).toMatchObject({ ok: true, file: { spaceId: "s1", projectId: null } });
  });

  it("thư mục dự án đã lưu nhưng đã mất → ensureProjectFolderId tạo bù, file vào id mới (T036)", async () => {
    const deps = makeDeps({
      ensureProjectFolderId: vi.fn().mockResolvedValue("f-recreated-project"),
      createDriveFile: driveOk({ parents: ["f-recreated-project"] }),
    });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(USER, { space: SPACE_ROW, project: PROJECT_ROW }, LOG);
    expect(deps.createDriveFile).toHaveBeenCalledWith(USER, {
      name: "A",
      kind: "doc",
      parentId: "f-recreated-project",
    });
    expect(result).toMatchObject({ ok: true, file: { projectId: "p1", projectName: "Website" } });
  });

  it.each([
    ["không gian", undefined],
    ["dự án", "p1"],
  ] as const)("thư mục %s đã lưu, ensure trả null → drive_error, không gọi createDriveFile", async (_label, projectId) => {
    const deps = makeDeps({
      ensureSpaceFolderId: vi.fn().mockResolvedValue(null),
      ensureProjectFolderId: vi.fn().mockResolvedValue(null),
    });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_error" });
    expect(projectId ? deps.ensureProjectFolderId : deps.ensureSpaceFolderId).toHaveBeenCalled();
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("thư mục đã lưu nhưng chưa có scope → drive_not_connected, không kiểm thư mục / gọi Drive", async () => {
    const deps = makeDeps({ hasDriveScope: vi.fn().mockResolvedValue(false) });

    const result = await createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(deps.ensureProjectFolderId).not.toHaveBeenCalled();
    expect(deps.createDriveFile).not.toHaveBeenCalled();
  });

  it("createDriveFile not_connected → drive_not_connected", async () => {
    const deps = makeDeps({ createDriveFile: vi.fn().mockResolvedValue({ status: "not_connected" }) });

    await expect(createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps)).resolves.toEqual({
      ok: false,
      reason: "drive_not_connected",
    });
  });

  it("createDriveFile error → drive_error", async () => {
    const deps = makeDeps({ createDriveFile: vi.fn().mockResolvedValue({ status: "error" }) });

    await expect(createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps)).resolves.toEqual({
      ok: false,
      reason: "drive_error",
    });
  });

  it("Drive thiếu modifiedTime / parents → dùng now() và thư mục đích", async () => {
    const deps = makeDeps({ createDriveFile: driveOk({ modifiedTime: null, parents: undefined }) });

    const result = await createFile(USER, { name: "A", kind: "sheet", spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toMatchObject({
      ok: true,
      file: { modifiedAt: NOW.toISOString(), spaceId: "s1", projectId: "p1", projectName: "Website" },
    });
  });

  it("file Drive không ánh xạ được (mimeType lạ) → drive_error, log đúng một dòng an toàn", async () => {
    const deps = makeDeps({ createDriveFile: driveOk({ mimeType: "text/plain" }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(
        createFile(USER, { name: "Bí mật", kind: "doc", spaceId: "s1", projectId: "p1" }, deps),
      ).resolves.toEqual({ ok: false, reason: "drive_error" });
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0]).toEqual([
        "[files] File Drive vừa tạo không ánh xạ được",
        { userId: USER, spaceId: "s1", projectId: "p1" },
      ]);
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain("Kế hoạch");
      expect(logged).not.toContain("Bí mật");
      expect(logged).not.toContain("docs.google.com");
    } finally {
      log.mockRestore();
    }
  });

  it("file không ánh xạ được trong không gian (không dự án) → log projectId null", async () => {
    const deps = makeDeps({ createDriveFile: driveOk({ mimeType: "text/plain" }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps);
      expect(log.mock.calls).toEqual([
        ["[files] File Drive vừa tạo không ánh xạ được", { userId: USER, spaceId: "s1", projectId: null }],
      ]);
    } finally {
      log.mockRestore();
    }
  });

  it("createDriveFile error → không log ở createFile", async () => {
    const deps = makeDeps({ createDriveFile: vi.fn().mockResolvedValue({ status: "error" }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await createFile(USER, { name: "A", kind: "doc", spaceId: "s1" }, deps);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});

describe("attachFile", () => {
  const NOW = new Date("2026-11-27T09:00:00.000Z");
  const SPACE_ROW = { id: "s1", name: "Công việc", driveFolderId: "f-s1" };
  const PROJECT_ROW = { id: "p1", name: "Website", driveFolderId: "f-p1" };
  const SELECT = { id: true, name: true, driveFolderId: true };
  const LOG = { prefix: "[files]" };
  const TARGET = "1AbCdEfGhIjKlMnOp";

  function shortcutFile(overrides: Partial<RawDriveFile> = {}): RawDriveFile {
    return {
      id: "sc-1",
      name: "Báo cáo quý",
      mimeType: DRIVE_SHORTCUT_MIME,
      modifiedTime: "2026-11-27T08:59:00.000Z",
      webViewLink: "https://drive.google.com/file/d/sc-1/view",
      parents: ["f-s1"],
      shortcutDetails: { targetId: TARGET, targetMimeType: DOC_KIND_MIME.sheet },
      ...overrides,
    };
  }

  function attachOk(overrides: Partial<RawDriveFile> = {}) {
    return vi.fn().mockResolvedValue({ status: "ok", file: shortcutFile(overrides) });
  }

  function makeDeps(overrides: Partial<AttachFileDeps> = {}) {
    return {
      attachShortcut: attachOk(),
      hasDriveScope: vi.fn().mockResolvedValue(true),
      ...passthroughEnsure(),
      now: () => NOW,
      ...overrides,
    } satisfies AttachFileDeps;
  }

  beforeEach(() => {
    space.findFirst.mockResolvedValue(SPACE_ROW);
    project.findFirst.mockResolvedValue(PROJECT_ROW);
  });

  it("không gian của user khác → not_found, truy vấn lọc userId, không gọi Google", async () => {
    space.findFirst.mockResolvedValue(null);
    const deps = makeDeps();

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s-other" }, deps);

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(space.findFirst).toHaveBeenCalledWith({ where: { id: "s-other", userId: USER }, select: SELECT });
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(deps.hasDriveScope).not.toHaveBeenCalled();
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it("dự án không thuộc spaceId → not_found (where có userId + spaceId), không gọi Google", async () => {
    project.findFirst.mockResolvedValue(null);
    const deps = makeDeps();

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p9" }, deps);

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(project.findFirst).toHaveBeenCalledWith({ where: { id: "p9", userId: USER, spaceId: "s1" }, select: SELECT });
    expect(deps.hasDriveScope).not.toHaveBeenCalled();
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it("không có projectId → gắn vào thư mục không gian, item đúng tên + shortcut: true", async () => {
    const deps = makeDeps();

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps);

    expect(project.findFirst).not.toHaveBeenCalled();
    expect(deps.hasDriveScope).toHaveBeenCalledWith(USER);
    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, SPACE_ROW, LOG);
    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-s1" });
    expect(result).toEqual({
      ok: true,
      file: {
        id: "sc-1",
        name: "Báo cáo quý",
        kind: "sheet",
        url: `https://docs.google.com/spreadsheets/d/${TARGET}/edit`,
        modifiedAt: "2026-11-27T08:59:00.000Z",
        spaceId: "s1",
        spaceName: "Công việc",
        projectId: null,
        projectName: null,
        shortcut: true,
      },
    });
  });

  it("có projectId → parentId là thư mục dự án, item có projectName", async () => {
    const deps = makeDeps({ attachShortcut: attachOk({ parents: ["f-p1"] }) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-p1" });
    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(USER, { space: SPACE_ROW, project: PROJECT_ROW }, LOG);
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      file: { spaceId: "s1", spaceName: "Công việc", projectId: "p1", projectName: "Website", shortcut: true },
    });
  });

  it("thư mục không gian null → kiểm scope, tạo bù rồi gắn vào thư mục mới", async () => {
    space.findFirst.mockResolvedValue({ ...SPACE_ROW, driveFolderId: null });
    const deps = makeDeps({ attachShortcut: attachOk({ parents: ["f-new-space"] }) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps);

    expect(deps.hasDriveScope).toHaveBeenCalledWith(USER);
    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, { ...SPACE_ROW, driveFolderId: null }, LOG);
    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-new-space" });
    expect(result).toMatchObject({ ok: true, file: { spaceId: "s1", projectId: null, shortcut: true } });
  });

  it("thư mục dự án null → ensureProjectFolderId (kèm không gian) rồi gắn", async () => {
    project.findFirst.mockResolvedValue({ ...PROJECT_ROW, driveFolderId: null });
    const deps = makeDeps({ attachShortcut: attachOk({ parents: ["f-new-project"] }) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(
      USER,
      { space: SPACE_ROW, project: { ...PROJECT_ROW, driveFolderId: null } },
      LOG,
    );
    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-new-project" });
    expect(result).toMatchObject({ ok: true, file: { projectId: "p1", projectName: "Website" } });
  });

  it("tạo bù thư mục lỗi → drive_error, không gọi gắn", async () => {
    project.findFirst.mockResolvedValue({ ...PROJECT_ROW, driveFolderId: null });
    const deps = makeDeps({ ensureProjectFolderId: vi.fn().mockResolvedValue(null) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_error" });
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it("chưa có scope khi cần tạo bù → drive_not_connected, không tạo bù / gắn", async () => {
    space.findFirst.mockResolvedValue({ ...SPACE_ROW, driveFolderId: null });
    const deps = makeDeps({ hasDriveScope: vi.fn().mockResolvedValue(false) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it("thư mục không gian đã lưu nhưng đã mất → tạo bù, gắn vào id mới (T036)", async () => {
    const deps = makeDeps({
      ensureSpaceFolderId: vi.fn().mockResolvedValue("f-recreated-space"),
      attachShortcut: attachOk({ parents: ["f-recreated-space"] }),
    });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps);

    expect(deps.ensureSpaceFolderId).toHaveBeenCalledWith(USER, SPACE_ROW, LOG);
    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-recreated-space" });
    expect(result).toMatchObject({ ok: true, file: { spaceId: "s1", projectId: null, shortcut: true } });
  });

  it("thư mục dự án đã lưu nhưng đã mất → tạo bù, gắn vào id mới (T036)", async () => {
    const deps = makeDeps({
      ensureProjectFolderId: vi.fn().mockResolvedValue("f-recreated-project"),
      attachShortcut: attachOk({ parents: ["f-recreated-project"] }),
    });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p1" }, deps);

    expect(deps.ensureProjectFolderId).toHaveBeenCalledWith(USER, { space: SPACE_ROW, project: PROJECT_ROW }, LOG);
    expect(deps.attachShortcut).toHaveBeenCalledWith(USER, { targetId: TARGET, parentId: "f-recreated-project" });
    expect(result).toMatchObject({ ok: true, file: { projectId: "p1", projectName: "Website", shortcut: true } });
  });

  it.each([
    ["không gian", undefined],
    ["dự án", "p1"],
  ] as const)("thư mục %s đã lưu, ensure trả null → drive_error, không gắn", async (_label, projectId) => {
    const deps = makeDeps({
      ensureSpaceFolderId: vi.fn().mockResolvedValue(null),
      ensureProjectFolderId: vi.fn().mockResolvedValue(null),
    });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_error" });
    expect(projectId ? deps.ensureProjectFolderId : deps.ensureSpaceFolderId).toHaveBeenCalled();
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it("thư mục đã lưu nhưng chưa có scope → drive_not_connected, không kiểm thư mục / gắn", async () => {
    const deps = makeDeps({ hasDriveScope: vi.fn().mockResolvedValue(false) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps);

    expect(result).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(deps.ensureSpaceFolderId).not.toHaveBeenCalled();
    expect(deps.attachShortcut).not.toHaveBeenCalled();
  });

  it.each([
    ["already_attached", "already_attached"],
    ["invalid_target", "invalid_target"],
    ["not_connected", "drive_not_connected"],
    ["error", "drive_error"],
  ] as const)("attachShortcut %s → %s", async (status, reason) => {
    const deps = makeDeps({ attachShortcut: vi.fn().mockResolvedValue({ status }) });

    await expect(attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps)).resolves.toEqual({
      ok: false,
      reason,
    });
  });

  it("lối tắt thiếu modifiedTime / parents → dùng now() và thư mục đích", async () => {
    const deps = makeDeps({ attachShortcut: attachOk({ modifiedTime: null, parents: undefined }) });

    const result = await attachFile(USER, { driveFileId: TARGET, spaceId: "s1", projectId: "p1" }, deps);

    expect(result).toMatchObject({
      ok: true,
      file: { modifiedAt: NOW.toISOString(), projectId: "p1", projectName: "Website", shortcut: true },
    });
  });

  it("lối tắt không ánh xạ được → drive_error, log một dòng an toàn", async () => {
    const deps = makeDeps({
      attachShortcut: attachOk({ shortcutDetails: { targetId: TARGET, targetMimeType: "application/pdf" } }),
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(attachFile(USER, { driveFileId: TARGET, spaceId: "s1" }, deps)).resolves.toEqual({
        ok: false,
        reason: "drive_error",
      });
      expect(log.mock.calls).toEqual([
        ["[files] Lối tắt Drive vừa tạo không ánh xạ được", { userId: USER, spaceId: "s1", projectId: null }],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("Báo cáo quý");
    } finally {
      log.mockRestore();
    }
  });
});

describe("listFiles — kiểm file đích của lối tắt (T035)", () => {
  const T_OK = "targetOk000001";
  const T_MISSING = "targetMissing01";
  const T_UNKNOWN = "targetUnknown01";
  const T_PROJECT = "targetProject01";

  function shortcut(id: string, parent: string, targetId: string, modifiedTime = "2026-11-26T00:00:00.000Z"): RawDriveFile {
    return raw(id, parent, modifiedTime, {
      mimeType: DRIVE_SHORTCUT_MIME,
      webViewLink: null,
      shortcutDetails: { targetId, targetMimeType: DOC_KIND_MIME.doc },
    });
  }

  function states(entries: [string, "ok" | "missing" | "unknown"][]) {
    return vi.fn().mockResolvedValue(new Map(entries));
  }

  it("spaceId: chỉ lối tắt có đích missing được đặt targetMissing; ok / unknown / file thường không có cờ", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        shortcut("sc-ok", "f-s1", T_OK, "2026-11-26T00:00:00.000Z"),
        shortcut("sc-missing", "f-s1", T_MISSING, "2026-11-25T00:00:00.000Z"),
        shortcut("sc-unknown", "f-p1", T_UNKNOWN, "2026-11-24T00:00:00.000Z"),
        raw(T_MISSING, "f-s1", "2026-11-23T00:00:00.000Z"),
      ],
    });
    const check = states([
      [T_OK, "ok"],
      [T_MISSING, "missing"],
      [T_UNKNOWN, "unknown"],
    ]);

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.files.map((file) => [file.id, file.targetMissing])).toEqual([
      ["sc-ok", undefined],
      ["sc-missing", true],
      ["sc-unknown", undefined],
      [T_MISSING, undefined],
    ]);
    expect(result.files.find((file) => file.id === "sc-ok")).not.toHaveProperty("targetMissing");
  });

  it("truyền id đích (không phải id lối tắt) của đúng các lối tắt trong kết quả, bỏ file thường", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        shortcut("sc-ok", "f-s1", T_OK),
        shortcut("sc-missing", "f-p1", T_MISSING),
        raw("plain-file-1", "f-s1", "2026-11-20T00:00:00.000Z"),
      ],
    });
    const check = states([]);

    await listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check });

    expect(check).toHaveBeenCalledTimes(1);
    const [userId, ids] = check.mock.calls[0];
    expect(userId).toBe(USER);
    expect([...ids].sort()).toEqual([T_MISSING, T_OK].sort());
  });

  it("chỉ kiểm file thật sự trả về: lối tắt bị cắt theo limit / ngoài phạm vi / lệch kind không được kiểm", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [
        shortcut("sc-new", "f-s1", T_OK, "2026-11-26T00:00:00.000Z"),
        shortcut("sc-old", "f-s1", T_MISSING, "2026-11-01T00:00:00.000Z"),
        shortcut("sc-outside", "f-s2", T_UNKNOWN, "2026-11-27T00:00:00.000Z"),
      ],
    });
    const check = states([]);

    await listFiles(USER, { spaceId: "s1", limit: 1 }, { checkShortcutTargets: check });

    expect(check).toHaveBeenCalledWith(USER, [T_OK]);
  });

  it("projectId: đặt cờ cho lối tắt có đích missing trong thư mục dự án", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [shortcut("sc-project", "f-p1", T_PROJECT), shortcut("sc-project-ok", "f-p1", T_OK)],
    });
    const check = states([
      [T_PROJECT, "missing"],
      [T_OK, "ok"],
    ]);

    const result = await listFiles(USER, { projectId: "p1", limit: 20 }, { checkShortcutTargets: check });

    expect(check).toHaveBeenCalledWith(USER, expect.arrayContaining([T_PROJECT, T_OK]));
    expect(result).toMatchObject({
      ok: true,
      files: [
        { id: "sc-project", targetMissing: true },
        { id: "sc-project-ok", shortcut: true },
      ],
    });
    if (result.ok) expect(result.files[1].targetMissing).toBeUndefined();
  });

  it("mặc định nạp checkShortcutTargets từ module google khi có phạm vi", async () => {
    listDriveFiles.mockResolvedValue({ status: "ok", files: [shortcut("sc-missing", "f-s1", T_MISSING)] });
    checkShortcutTargets.mockResolvedValue(new Map([[T_MISSING, "missing"]]));

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 });

    expect(checkShortcutTargets).toHaveBeenCalledWith(USER, [T_MISSING]);
    expect(result).toMatchObject({ ok: true, files: [{ id: "sc-missing", targetMissing: true }] });
  });

  it("không lọc: cũng kiểm đích của lối tắt và đặt targetMissing (T083)", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [shortcut("sc-missing", "f-s1", T_MISSING), shortcut("sc-ok", "f-s1", T_OK)],
    });
    const check = states([
      [T_MISSING, "missing"],
      [T_OK, "ok"],
    ]);

    const result = await listFiles(USER, { limit: 20 }, { checkShortcutTargets: check });

    expect(check).toHaveBeenCalledExactlyOnceWith(USER, [T_MISSING, T_OK]);
    expect(result).toMatchObject({ ok: true, files: expect.arrayContaining([expect.objectContaining({ id: "sc-missing", targetMissing: true })]) });
    if (result.ok) expect(result.files.find((file) => file.id === "sc-ok")?.targetMissing).toBeUndefined();
  });

  it("không lọc, không có lối tắt nào → không kiểm", async () => {
    listDriveFiles.mockResolvedValue({ status: "ok", files: [raw("plain-file-1", "f-s1", "2026-11-20T00:00:00.000Z")] });
    const check = states([]);

    await listFiles(USER, { limit: 20 }, { checkShortcutTargets: check });

    expect(check).not.toHaveBeenCalled();
  });

  it("có phạm vi nhưng không có lối tắt nào → không kiểm", async () => {
    listDriveFiles.mockResolvedValue({ status: "ok", files: [raw("plain-file-1", "f-s1", "2026-11-20T00:00:00.000Z")] });
    const check = states([]);

    await listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check });
    await listFiles(USER, { projectId: "p1", limit: 20 }, { checkShortcutTargets: check });

    expect(check).not.toHaveBeenCalled();
  });

  it("lối tắt không suy được id đích (thiếu targetId) → không gửi đi kiểm", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [raw("sc-no-target", "f-s1", "2026-11-20T00:00:00.000Z", {
        mimeType: DRIVE_SHORTCUT_MIME,
        webViewLink: null,
        shortcutDetails: { targetId: null, targetMimeType: DOC_KIND_MIME.doc },
      })],
    });
    const check = states([]);

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check });

    expect(check).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, files: [{ id: "sc-no-target", shortcut: true }] });
  });

  it("checkShortcutTargets ném → vẫn ok, file không có cờ, log đúng một dòng an toàn (fail-open)", async () => {
    listDriveFiles.mockResolvedValue({
      status: "ok",
      files: [shortcut("sc-missing", "f-s1", T_MISSING), raw("plain-file-1", "f-s1", "2026-11-20T00:00:00.000Z")],
    });
    const secret = Object.assign(new Error(`lộ ${T_MISSING} sc-missing token-abc`), { name: "TypeError" });
    const check = vi.fn().mockRejectedValue(secret);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check });

    expect(result).toMatchObject({ ok: true, files: [{ id: "sc-missing", shortcut: true }, { id: "plain-file-1" }] });
    if (result.ok) expect(result.files.every((file) => file.targetMissing === undefined)).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[files] Không kiểm được file đích của lối tắt", { userId: USER, error: "TypeError" });
    const logged = JSON.stringify(log.mock.calls);
    for (const leak of [T_MISSING, "sc-missing", "token-abc", "lộ", "stack"]) expect(logged).not.toContain(leak);
    log.mockRestore();
  });

  it("nạp module google mặc định thất bại → vẫn ok, không cờ, một dòng log", async () => {
    listDriveFiles.mockResolvedValue({ status: "ok", files: [shortcut("sc-missing", "f-s1", T_MISSING)] });
    checkShortcutTargets.mockRejectedValue(new Error("import failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await listFiles(USER, { spaceId: "s1", limit: 20 });

    expect(result).toMatchObject({ ok: true, files: [{ id: "sc-missing" }] });
    if (result.ok) expect(result.files[0].targetMissing).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[files] Không kiểm được file đích của lối tắt", { userId: USER, error: "Error" });
    log.mockRestore();
  });

  it("Drive lỗi khi liệt kê → không kiểm đích", async () => {
    listDriveFiles.mockResolvedValue({ status: "error" });
    const check = states([]);

    await expect(listFiles(USER, { spaceId: "s1", limit: 20 }, { checkShortcutTargets: check })).resolves.toEqual({
      ok: false,
      reason: "drive_error",
    });
    expect(check).not.toHaveBeenCalled();
  });
});

describe("unlinkFile (T035)", () => {
  const FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";

  function makeDeps(status: "ok" | "not_found" | "not_connected" | "error" = "ok") {
    return { unlinkShortcut: vi.fn().mockResolvedValue({ status }) } satisfies UnlinkFileDeps;
  }

  it("truy vấn không gian + dự án lọc theo userId, có take", async () => {
    await unlinkFile(USER, FILE_ID, makeDeps());

    expect(space.findMany).toHaveBeenCalledTimes(1);
    const args = space.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: USER });
    expect(args.take).toBeGreaterThan(0);
    expect(args.select).toEqual({ ...PROJECT_SELECT, projects: SCOPED_PROJECTS });
  });

  it("thư mục được phép = mọi thư mục không gian + dự án khác null của user", async () => {
    const deps = makeDeps();

    await expect(unlinkFile(USER, FILE_ID, deps)).resolves.toEqual({ ok: true });

    expect(deps.unlinkShortcut).toHaveBeenCalledTimes(1);
    const [userId, input] = deps.unlinkShortcut.mock.calls[0];
    expect(userId).toBe(USER);
    expect(input.fileId).toBe(FILE_ID);
    expect([...input.allowedParentIds].sort()).toEqual(["f-p1", "f-s1", "f-s2"]);
  });

  it("thư mục của user khác không lọt vào: chỉ dùng kết quả truy vấn theo userId", async () => {
    space.findMany.mockImplementation(async ({ where }: { where: { userId: string } }) =>
      where.userId === USER ? [] : SPACES,
    );
    const deps = makeDeps();

    await expect(unlinkFile(USER, FILE_ID, deps)).resolves.toEqual({ ok: false, reason: "not_found" });
    expect(deps.unlinkShortcut).not.toHaveBeenCalled();
  });

  it("user không có thư mục nào → not_found, không gọi Drive", async () => {
    fixture = [{ id: "s3", name: "Không thư mục", driveFolderId: null, projects: [{ id: "p3", name: "Trống", driveFolderId: null }] }];
    const deps = makeDeps();

    await expect(unlinkFile(USER, FILE_ID, deps)).resolves.toEqual({ ok: false, reason: "not_found" });
    expect(deps.unlinkShortcut).not.toHaveBeenCalled();
  });

  it.each([
    ["not_found", { ok: false, reason: "not_found" }],
    ["not_connected", { ok: false, reason: "drive_not_connected" }],
    ["error", { ok: false, reason: "drive_error" }],
  ] as const)("Drive %s → %o", async (status, expected) => {
    await expect(unlinkFile(USER, FILE_ID, makeDeps(status))).resolves.toEqual(expected);
  });

  it("mặc định nạp unlinkDriveShortcut từ module google", async () => {
    unlinkDriveShortcut.mockResolvedValue({ status: "ok" });

    await expect(unlinkFile(USER, FILE_ID)).resolves.toEqual({ ok: true });
    expect(unlinkDriveShortcut).toHaveBeenCalledWith(USER, { fileId: FILE_ID, allowedParentIds: expect.any(Set) });
  });
});

describe("createFile · bước thư mục vượt hạn tổng (T066)", () => {
  it("drive_error đúng 25 s, không gọi createDriveFile", async () => {
    vi.useFakeTimers();
    space.findFirst.mockResolvedValue({ id: "s1", name: "S", driveFolderId: null });
    project.findFirst.mockResolvedValue({ id: "p1", name: "P", driveFolderId: null });
    const createDriveFile = vi.fn();
    /** Ba bước Google treo, mỗi bước hạn 10 s, như `ensure*` khi phải tạo bù. */
    const ensureProjectFolderId = async () => {
      for (let step = 0; step < 3; step += 1) {
        await runWithDeadline(() => new Promise<never>(() => {}), 10_000, "hết hạn");
      }
      return null;
    };
    const deps: CreateFileDeps = {
      hasDriveScope: async () => true,
      ensureSpaceFolderId: vi.fn(),
      ensureProjectFolderId,
      createDriveFile,
    };
    const settled = vi.fn();

    const pending = withGoogleDeadline(25_000, undefined, () =>
      createFile(USER, { name: "A", kind: "doc", spaceId: "s1", projectId: "p1" }, deps),
    ).then(settled);
    await vi.advanceTimersByTimeAsync(24_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(settled).toHaveBeenCalledWith({ ok: false, reason: "drive_error" });
    expect(createDriveFile).not.toHaveBeenCalled();
    await pending;
    vi.useRealTimers();
  });
});
