import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDriveFilesQuery,
  DOC_KIND_MIME,
  DRIVE_PARENTS_PER_QUERY,
  DRIVE_SHORTCUT_MIME,
  type RawDriveFile,
} from "@/shared/utils/drive-files";
import type { DriveProvisionDeps } from "@/core/google/drive-provision";

const db = vi.hoisted(() => ({ space: { findMany: vi.fn() } }));
vi.mock("@/core/db", () => ({ prisma: db }));

import { countDriveFiles, COUNT_MAX_PAGES, COUNT_MAX_QUERIES } from "./drive-file-counts";
import { withGoogleDeadline } from "@/core/google/deadline";

const USER = "user-1";
const DOC = DOC_KIND_MIME.doc;

interface FolderRow {
  id: string;
  name: string;
  driveFolderId: string | null;
}
interface SpaceRow extends FolderRow {
  projects: FolderRow[];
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
];

function raw(id: string, parent: string, extra: Partial<RawDriveFile> = {}): RawDriveFile {
  return { id, name: id, mimeType: DOC, modifiedTime: "2026-11-26T08:00:00.000Z", parents: [parent], ...extra };
}

/** Drive giả: `pagesByQuery(q)` là các trang file; có trang kế thì trả `nextPageToken`. */
function makeDrive(pagesByQuery: (q: string) => RawDriveFile[][], delayMs = 0) {
  let inFlight = 0;
  let maxInFlight = 0;
  const list = vi.fn(async (params: { q?: string | null; pageToken?: string | null; pageSize?: number | null }) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    inFlight -= 1;
    const pages = pagesByQuery(params.q ?? "");
    const pageIndex = params.pageToken ? Number(params.pageToken) : 0;
    const next = pageIndex + 1 < pages.length ? String(pageIndex + 1) : undefined;
    return { data: { files: pages[pageIndex] ?? [], nextPageToken: next } };
  });
  const get = vi.fn();
  const drive = { files: { list, get } };
  return { drive, list, get, maxInFlight: () => maxInFlight };
}

function makeDeps(drive: unknown, overrides: Partial<DriveProvisionDeps> = {}): DriveProvisionDeps {
  return {
    hasDriveScope: vi.fn(async () => true),
    getDrive: vi.fn(async () => drive as Awaited<ReturnType<DriveProvisionDeps["getDrive"]>>),
    ...overrides,
  };
}

function namedError(name: string): Error {
  const error = new Error("x");
  error.name = name;
  return error;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.space.findMany.mockResolvedValue(SPACES);
});

describe("countDriveFiles — đếm", () => {
  it("đếm khớp toDriveFileItem; không gian gồm cả file của dự án; bỏ file không hợp lệ", async () => {
    const fake = makeDrive(() => [
      [
        raw("a", "f-s1"),
        raw("b", "f-p1"),
        raw("c", "f-p1"),
        raw("d", "f-s2"),
        raw("dup", "f-s2"),
        raw("dup", "f-s2"), // trùng id → đếm một lần
        raw("noTime", "f-s1", { modifiedTime: null }),
        raw("odd", "f-s1", { mimeType: "image/png" }),
        raw("outside", "f-other"),
        { id: "sc", name: "sc", mimeType: DRIVE_SHORTCUT_MIME, modifiedTime: "2026-11-26T08:00:00.000Z", parents: ["f-p1"], shortcutDetails: { targetId: "T1", targetMimeType: DOC } },
        { id: "badsc", mimeType: DRIVE_SHORTCUT_MIME, modifiedTime: "2026-11-26T08:00:00.000Z", parents: ["f-s1"], shortcutDetails: { targetId: "T2", targetMimeType: "image/png" } },
      ],
    ]);
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(result).toEqual({
      ok: true,
      counts: {
        spaces: { s1: { count: 4, capped: false }, s2: { count: 2, capped: false } },
        projects: { p1: { count: 3, capped: false }, p2: { count: 0, capped: false } },
      },
    });
  });

  it("không bao giờ gọi files.get (không kiểm đích lối tắt)", async () => {
    const fake = makeDrive(() => [[raw("a", "f-s1")]]);
    await countDriveFiles(USER, makeDeps(fake.drive));
    expect(fake.get).not.toHaveBeenCalled();
  });

  it("dùng pageSize 1000 và q dựng bằng buildDriveFilesQuery", async () => {
    const fake = makeDrive(() => [[]]);
    await countDriveFiles(USER, makeDeps(fake.drive));
    const params = fake.list.mock.calls[0][0];
    expect(params.pageSize).toBe(1000);
    expect(params.q).toBe(buildDriveFilesQuery({ parentIds: ["f-s1", "f-p1", "f-s2"] }));
  });

  it("chưa có thư mục nào → rỗng, không gọi Google", async () => {
    db.space.findMany.mockResolvedValue([{ id: "s9", name: "Mới", driveFolderId: null, projects: [] }]);
    const getDrive = vi.fn();
    const result = await countDriveFiles(USER, { hasDriveScope: vi.fn(async () => true), getDrive });
    expect(result).toEqual({
      ok: true,
      counts: { spaces: { s9: { count: 0, capped: false } }, projects: {} },
    });
    expect(getDrive).not.toHaveBeenCalled();
  });
});

describe("countDriveFiles — phân trang / trần", () => {
  it("chỉ đọc tối đa COUNT_MAX_PAGES trang mỗi q; còn trang dư → capped", async () => {
    const many = [[raw("a", "f-p1")], [raw("b", "f-p1")], [raw("c", "f-p1")]];
    const fake = makeDrive(() => many);
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(fake.list).toHaveBeenCalledTimes(COUNT_MAX_PAGES);
    expect(result).toMatchObject({
      ok: true,
      counts: {
        spaces: { s1: { count: 2, capped: true }, s2: { count: 0, capped: true } },
        projects: { p1: { count: 2, capped: true } },
      },
    });
  });

  it("đủ 2 trang mà không còn trang kế → không capped", async () => {
    const fake = makeDrive(() => [[raw("a", "f-p1")], [raw("b", "f-s1")]]);
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(fake.list).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ ok: true, counts: { spaces: { s1: { count: 2, capped: false } } } });
  });

  it("capped chỉ áp cho không gian / dự án thuộc khối q còn trang dư", async () => {
    const spaces: SpaceRow[] = [
      { id: "big", name: "Lớn", driveFolderId: "f-big", projects: [] },
      ...Array.from({ length: DRIVE_PARENTS_PER_QUERY - 1 }, (_, i) => ({
        id: `f${i}`, name: "n", driveFolderId: `f-f${i}`, projects: [],
      })),
      { id: "tail", name: "Cuối", driveFolderId: "f-tail", projects: [] },
    ];
    db.space.findMany.mockResolvedValue(spaces);
    const fake = makeDrive((q) => (q.includes("'f-tail'") ? [[raw("t", "f-tail")]] : [[raw("x", "f-big")], [raw("y", "f-big")], [raw("z", "f-big")]]));
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(result).toMatchObject({
      ok: true,
      counts: { spaces: { big: { capped: true }, tail: { count: 1, capped: false } } },
    });
  });

  it("quá COUNT_MAX_QUERIES khối → bỏ không gian không nằm trọn trong phần đã truy vấn", async () => {
    const spaces: SpaceRow[] = [{ id: "lead", name: "Dẫn", driveFolderId: "f-lead", projects: [] }];
    for (let s = 0; s < COUNT_MAX_QUERIES; s += 1) {
      spaces.push({
        id: `s${s}`,
        name: "n",
        driveFolderId: `f-s${s}`,
        projects: Array.from({ length: DRIVE_PARENTS_PER_QUERY - 1 }, (_, p) => ({
          id: `s${s}p${p}`, name: "p", driveFolderId: `f-s${s}p${p}`,
        })),
      });
    }
    db.space.findMany.mockResolvedValue(spaces);
    const fake = makeDrive(() => [[]]);
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(fake.list).toHaveBeenCalledTimes(COUNT_MAX_QUERIES);
    if (!result.ok) throw new Error("expected ok");
    const keys = Object.keys(result.counts.spaces);
    expect(keys).toContain("lead");
    expect(keys).toContain("s8");
    expect(keys).not.toContain("s9");
    expect(Object.keys(result.counts.projects)).not.toContain("s9p0");
    expect(Object.keys(result.counts.projects)).toContain("s8p0");
  });

  it("chạy tối đa 5 files.list đồng thời", async () => {
    const spaces: SpaceRow[] = Array.from({ length: COUNT_MAX_QUERIES }, (_, s) => ({
      id: `s${s}`,
      name: "n",
      driveFolderId: null,
      projects: Array.from({ length: DRIVE_PARENTS_PER_QUERY }, (_, p) => ({
        id: `s${s}p${p}`, name: "p", driveFolderId: `f-s${s}p${p}`,
      })),
    }));
    db.space.findMany.mockResolvedValue(spaces);
    const fake = makeDrive(() => [[]], 5);
    await countDriveFiles(USER, makeDeps(fake.drive));
    expect(fake.list).toHaveBeenCalledTimes(COUNT_MAX_QUERIES);
    expect(fake.maxInFlight()).toBe(5);
  });
});

describe("countDriveFiles — quyền", () => {
  it("luôn lọc không gian và dự án theo userId", async () => {
    const fake = makeDrive(() => [[]]);
    await countDriveFiles(USER, makeDeps(fake.drive));
    const arg = db.space.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: USER });
    expect(arg.select.projects.where).toEqual({ userId: USER });
    expect(arg.take).toBeGreaterThan(0);
    expect(arg.select.projects.take).toBeGreaterThan(0);
  });
});

describe("countDriveFiles — khối lỗi riêng lẻ", () => {
  /** Hai khối: khối 1 = "big" + 39 không gian đệm, khối 2 = "tail" (project "tp" cùng khối). */
  function twoBlockSpaces(): SpaceRow[] {
    return [
      { id: "big", name: "Lớn", driveFolderId: "f-big", projects: [] },
      ...Array.from({ length: DRIVE_PARENTS_PER_QUERY - 1 }, (_, i) => ({
        id: `f${i}`, name: "n", driveFolderId: `f-f${i}`, projects: [],
      })),
      { id: "tail", name: "Cuối", driveFolderId: "f-tail", projects: [{ id: "tp", name: "p", driveFolderId: "f-tp" }] },
    ];
  }

  it("một khối lỗi: khối còn lại vẫn có số, không gian / dự án của khối lỗi vắng mặt, log một dòng", async () => {
    db.space.findMany.mockResolvedValue(twoBlockSpaces());
    const fake = makeDrive((q) => [[raw("x", q.includes("'f-tail'") ? "f-tail" : "f-big")]]);
    fake.list.mockImplementation(async (params: { q?: string | null }) => {
      if ((params.q ?? "").includes("'f-tail'")) throw new Error("secret-token");
      return { data: { files: [raw("x", "f-big")], nextPageToken: undefined } };
    });
    const result = await countDriveFiles(USER, makeDeps(fake.drive));
    expect(result).toEqual({
      ok: true,
      counts: { spaces: { big: { count: 1, capped: false }, ...Object.fromEntries(Array.from({ length: DRIVE_PARENTS_PER_QUERY - 1 }, (_, i) => [`f${i}`, { count: 0, capped: false }])) }, projects: {} },
    });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret-token");
  });

  it("mọi khối lỗi → drive_error", async () => {
    db.space.findMany.mockResolvedValue(twoBlockSpaces());
    const fake = makeDrive(() => [[]]);
    fake.list.mockRejectedValue(new Error("boom"));
    expect(await countDriveFiles(USER, makeDeps(fake.drive))).toEqual({ ok: false, reason: "drive_error" });
  });

  it("một khối lỗi thu hồi quyền → drive_not_connected cho cả lượt", async () => {
    db.space.findMany.mockResolvedValue(twoBlockSpaces());
    const fake = makeDrive(() => [[]]);
    fake.list.mockImplementation(async (params: { q?: string | null }) => {
      if ((params.q ?? "").includes("'f-tail'")) throw namedError("GoogleNotConnectedError");
      return { data: { files: [], nextPageToken: undefined } };
    });
    expect(await countDriveFiles(USER, makeDeps(fake.drive))).toEqual({ ok: false, reason: "drive_not_connected" });
  });

  it("mỗi q gửi đi khớp đúng thư mục của khối (không lệch parentIds / q)", async () => {
    db.space.findMany.mockResolvedValue(twoBlockSpaces());
    const fake = makeDrive(() => [[]]);
    await countDriveFiles(USER, makeDeps(fake.drive));
    const qs = fake.list.mock.calls.map((call) => call[0].q);
    const ids = ["f-big", ...Array.from({ length: DRIVE_PARENTS_PER_QUERY - 1 }, (_, i) => `f-f${i}`), "f-tail", "f-tp"];
    expect(qs).toEqual([
      buildDriveFilesQuery({ parentIds: ids.slice(0, DRIVE_PARENTS_PER_QUERY) }),
      buildDriveFilesQuery({ parentIds: ids.slice(DRIVE_PARENTS_PER_QUERY) }),
    ]);
  });
});

describe("countDriveFiles — lỗi", () => {
  it("thiếu scope → drive_not_connected, không getDrive", async () => {
    const deps = makeDeps(null, { hasDriveScope: vi.fn(async () => false) });
    expect(await countDriveFiles(USER, deps)).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(deps.getDrive).not.toHaveBeenCalled();
  });

  it("GoogleNotConnectedError → drive_not_connected, không log", async () => {
    const deps = makeDeps(null, { getDrive: vi.fn().mockRejectedValue(namedError("GoogleNotConnectedError")) });
    expect(await countDriveFiles(USER, deps)).toEqual({ ok: false, reason: "drive_not_connected" });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("một files.list lỗi → drive_error, log một dòng không lộ message", async () => {
    const fake = makeDrive(() => [[]]);
    fake.list.mockRejectedValue(new Error("secret-token"));
    expect(await countDriveFiles(USER, makeDeps(fake.drive))).toEqual({ ok: false, reason: "drive_error" });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret-token");
  });
});

describe("request bị client bỏ (T066)", () => {
  it("countDriveFiles: abort → drive_error, không log", async () => {
    const fake = makeDrive(() => [[]]);
    fake.list.mockReturnValue(new Promise<never>(() => {}));
    const request = new AbortController();

    const pending = withGoogleDeadline(60_000, request.signal, () => countDriveFiles(USER, makeDeps(fake.drive)));
    await vi.waitFor(() => expect(fake.list).toHaveBeenCalled());
    request.abort();

    await expect(pending).resolves.toEqual({ ok: false, reason: "drive_error" });
    expect(console.error).not.toHaveBeenCalled();
  });
});
