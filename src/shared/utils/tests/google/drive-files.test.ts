import { describe, expect, it } from "vitest";
import {
  ALREADY_ATTACHED_CODE,
  DEFAULT_DRIVE_FILE_NAME,
  DOC_KIND_MIME,
  DRIVE_FILE_CREATE_FIELDS,
  DRIVE_SHORTCUT_CREATE_FIELDS,
  DRIVE_SHORTCUT_MIME,
  DRIVE_TARGET_FIELDS,
  DRIVE_TARGET_STATE_FIELDS,
  DRIVE_UNLINK_FIELDS,
  DRIVE_RESOLVE_FIELDS,
  DRIVE_FILE_UNNAMED,
  DRIVE_NOT_CONNECTED_CODE,
  DRIVE_PARENTS_PER_QUERY,
  INVALID_TARGET_CODE,
  PICKER_NOT_CONFIGURED_CODE,
  SHORTCUT_KIND_PROPERTY,
  buildDriveFilesQuery,
  buildShortcutLookupQuery,
  buildFolderIndex,
  chunk,
  docKindFromMime,
  driveEditUrl,
  driveTargetId,
  escapeDriveQueryValue,
  isDriveFileItem,
  isUnlinkableShortcut,
  mergeRecent,
  pickRawDriveFile,
  toDriveFileItem,
  toDriveFileName,
  withTargetState,
  type FolderSpace,
} from "../../google/drive-files";
import type { DocKind, DriveFileItem } from "@/shared/types";
import { isDriveUrl } from "@/shared/schemas";

const DOC_MIME = "application/vnd.google-apps.document";
const SHEET_MIME = "application/vnd.google-apps.spreadsheet";
const SLIDE_MIME = "application/vnd.google-apps.presentation";
const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
const taggedShortcut = (kind: string) =>
  `(mimeType='${SHORTCUT_MIME}' and appProperties has { key='taskeoTargetKind' and value='${kind}' })`;
const ALL_KINDS = `(mimeType='${DOC_MIME}' or ${taggedShortcut("doc")} or mimeType='${SHEET_MIME}' or ${taggedShortcut("sheet")})`;
const TARGET_ID = "1AbC_def-GHIjkl";

function kindClause(kind: DocKind, mime: string): string {
  return `(mimeType='${mime}' or (mimeType='${SHORTCUT_MIME}' and appProperties has { key='taskeoTargetKind' and value='${kind}' }))`;
}

const SPACES: FolderSpace[] = [
  {
    id: "s1",
    name: "Học tập",
    driveFolderId: "fs1",
    projects: [
      { id: "p1", name: "Luận văn", driveFolderId: "fp1" },
      { id: "p2", name: "Chưa có thư mục", driveFolderId: null },
    ],
  },
  { id: "s2", name: "Công việc", driveFolderId: null, projects: [{ id: "p3", name: "Bán lẻ", driveFolderId: "fp3" }] },
];

function raw(overrides: Record<string, unknown> = {}) {
  return {
    id: "f1",
    name: "Đề cương",
    mimeType: DOC_MIME,
    modifiedTime: "2026-11-27T08:00:00.000Z",
    webViewLink: "https://docs.google.com/document/d/f1/edit",
    parents: ["fs1"],
    ...overrides,
  };
}

function item(id: string, modifiedAt: string): DriveFileItem {
  return {
    id,
    name: id,
    kind: "doc",
    url: null,
    modifiedAt,
    spaceId: "s1",
    projectId: null,
    spaceName: "Học tập",
    projectName: null,
    shortcut: false,
  };
}

function shortcut(overrides: Record<string, unknown> = {}) {
  return raw({
    id: "sc1",
    name: "Báo cáo gốc",
    mimeType: SHORTCUT_MIME,
    webViewLink: "https://drive.google.com/file/d/sc1/view",
    shortcutDetails: { targetId: TARGET_ID, targetMimeType: DOC_MIME },
    ...overrides,
  });
}

describe("constants", () => {
  it("exposes the agreed values", () => {
    expect(DOC_KIND_MIME).toEqual({ doc: DOC_MIME, sheet: SHEET_MIME });
    expect(DRIVE_PARENTS_PER_QUERY).toBe(40);
    expect(DRIVE_NOT_CONNECTED_CODE).toBe("drive_not_connected");
    expect(DRIVE_FILE_UNNAMED).toBe("Không có tên");
    expect(DEFAULT_DRIVE_FILE_NAME).toBe("Tài liệu không tên");
    expect(DRIVE_FILE_CREATE_FIELDS).toBe("id,name,mimeType,modifiedTime,webViewLink,parents");
    expect(DRIVE_SHORTCUT_MIME).toBe(SHORTCUT_MIME);
    expect(SHORTCUT_KIND_PROPERTY).toBe("taskeoTargetKind");
    expect(ALREADY_ATTACHED_CODE).toBe("already_attached");
    expect(INVALID_TARGET_CODE).toBe("invalid_target");
    expect(PICKER_NOT_CONFIGURED_CODE).toBe("picker_not_configured");
    expect(DRIVE_SHORTCUT_CREATE_FIELDS).toBe(`${DRIVE_FILE_CREATE_FIELDS},shortcutDetails(targetId,targetMimeType)`);
    expect(DRIVE_TARGET_FIELDS).toBe("id,name,mimeType,trashed,parents");
    expect(DRIVE_RESOLVE_FIELDS).toBe("id,name,mimeType,trashed,shortcutDetails(targetId,targetMimeType)");
  });
});

describe("docKindFromMime", () => {
  it("maps the two supported Google mime types", () => {
    expect(docKindFromMime(DOC_MIME)).toBe("doc");
    expect(docKindFromMime(SHEET_MIME)).toBe("sheet");
    expect(docKindFromMime(SLIDE_MIME)).toBeNull();
  });

  it.each([[undefined], [null], [""], ["  "], ["application/pdf"], ["application/vnd.google-apps.folder"], [`${DOC_MIME} `]])(
    "returns null for %j",
    (mime) => {
      expect(docKindFromMime(mime)).toBeNull();
    },
  );

  it("does not match inherited object keys", () => {
    expect(docKindFromMime("toString")).toBeNull();
    expect(docKindFromMime("constructor")).toBeNull();
  });
});

describe("escapeDriveQueryValue", () => {
  it("giữ nguyên chuỗi thường và tiếng Việt", () => {
    expect(escapeDriveQueryValue("Không gian 1")).toBe("Không gian 1");
    expect(escapeDriveQueryValue("")).toBe("");
  });

  it("thoát dấu nháy đơn", () => {
    expect(escapeDriveQueryValue("it's")).toBe("it\\'s");
  });

  it("thoát dấu gạch chéo ngược", () => {
    expect(escapeDriveQueryValue("a\\b")).toBe("a\\\\b");
  });

  it("thoát \\ trước ' (không thoát hai lần)", () => {
    expect(escapeDriveQueryValue("\\'")).toBe("\\\\\\'");
    expect(escapeDriveQueryValue("'\\")).toBe("\\'\\\\");
  });

  it("không thể thoát khỏi chuỗi bằng ' or ...", () => {
    const out = escapeDriveQueryValue("x' or trashed=true or name='y");
    expect(out).toBe("x\\' or trashed=true or name=\\'y");
    expect(/(^|[^\\])'/.test(out)).toBe(false);
  });
});

describe("buildDriveFilesQuery", () => {
  it("lists every kind when no kind and no parents", () => {
    expect(buildDriveFilesQuery({})).toBe(`${ALL_KINDS} and trashed=false`);
  });

  it("filters one kind", () => {
    expect(buildDriveFilesQuery({ kind: "sheet" })).toBe(`${kindClause("sheet", SHEET_MIME)} and trashed=false`);
  });

  it("accepts shortcuts tagged with the kind when filtering by kind", () => {
    for (const [kind, mime] of [["doc", DOC_MIME], ["sheet", SHEET_MIME]] as const) {
      const q = buildDriveFilesQuery({ kind });
      expect(q).toContain(`mimeType='${SHORTCUT_MIME}' and appProperties has { key='taskeoTargetKind' and value='${kind}' }`);
      expect(q.startsWith(`(mimeType='${mime}' or (`)).toBe(true);
    }
  });

  it("without a kind, asks only for shortcuts to supported kinds so hidden ones never shorten a page", () => {
    const q = buildDriveFilesQuery({});
    expect(q.split(`mimeType='${SHORTCUT_MIME}'`)).toHaveLength(3);
    expect(q).toContain(taggedShortcut("doc"));
    expect(q).toContain(taggedShortcut("sheet"));
    expect(q).not.toContain("slide");
  });

  it("adds a modifiedTime cursor after the other clauses", () => {
    expect(buildDriveFilesQuery({ modifiedBefore: "2026-12-01T03:00:00.000Z" })).toBe(
      `${ALL_KINDS} and trashed=false and modifiedTime < '2026-12-01T03:00:00.000Z'`,
    );
    expect(buildDriveFilesQuery({ parentIds: ["a"], modifiedBefore: "2026-12-01T03:00:00.000Z" })).toBe(
      `${ALL_KINDS} and trashed=false and modifiedTime < '2026-12-01T03:00:00.000Z' and ('a' in parents)`,
    );
  });

  it("escapes the cursor value", () => {
    expect(buildDriveFilesQuery({ modifiedBefore: "x' or name contains 'y" })).toContain("modifiedTime < 'x\\' or name contains \\'y'");
  });

  it("ignores an empty parent list", () => {
    expect(buildDriveFilesQuery({ parentIds: [] })).toBe(`${ALL_KINDS} and trashed=false`);
  });

  it("adds one parent", () => {
    expect(buildDriveFilesQuery({ kind: "doc", parentIds: ["a"] })).toBe(
      `${kindClause("doc", DOC_MIME)} and trashed=false and ('a' in parents)`,
    );
  });

  it("ORs several parents in parentheses", () => {
    expect(buildDriveFilesQuery({ parentIds: ["a", "b", "c"] })).toBe(
      `${ALL_KINDS} and trashed=false and ('a' in parents or 'b' in parents or 'c' in parents)`,
    );
  });

  it("escapes ' and \\ in parent ids", () => {
    const q = buildDriveFilesQuery({ parentIds: ["x' or trashed=true or 'y", "a\\b"] });
    expect(q).toBe(`${ALL_KINDS} and trashed=false and ('x\\' or trashed=true or \\'y' in parents or 'a\\\\b' in parents)`);
  });

  it("does not modify the input", () => {
    const parentIds = ["a", "b"];
    buildDriveFilesQuery({ parentIds });
    expect(parentIds).toEqual(["a", "b"]);
  });
});

describe("chunk", () => {
  it("splits into groups of size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns one group when shorter than size", () => {
    expect(chunk(["a"], 40)).toEqual([["a"]]);
  });

  it("returns an empty list for empty input", () => {
    expect(chunk([], 3)).toEqual([]);
  });

  it("splits 81 parents into 40 / 40 / 1", () => {
    const ids = Array.from({ length: 81 }, (_, i) => `f${i}`);
    expect(chunk(ids, DRIVE_PARENTS_PER_QUERY).map((group) => group.length)).toEqual([40, 40, 1]);
  });

  it.each([[0], [-1], [1.5], [Number.NaN]])("throws for size %j", (size) => {
    expect(() => chunk([1, 2], size)).toThrow();
  });

  it("does not modify the input", () => {
    const items = [1, 2, 3];
    chunk(items, 2);
    expect(items).toEqual([1, 2, 3]);
  });
});

describe("buildFolderIndex", () => {
  it("maps space and project folders to their owners", () => {
    const index = buildFolderIndex(SPACES);
    expect(index.get("fs1")).toEqual({ spaceId: "s1", spaceName: "Học tập", projectId: null, projectName: null });
    expect(index.get("fp1")).toEqual({ spaceId: "s1", spaceName: "Học tập", projectId: "p1", projectName: "Luận văn" });
    expect(index.get("fp3")).toEqual({ spaceId: "s2", spaceName: "Công việc", projectId: "p3", projectName: "Bán lẻ" });
    expect(index.size).toBe(3);
  });

  it("skips null and blank folder ids", () => {
    const index = buildFolderIndex([{ id: "s", name: "S", driveFolderId: "  ", projects: [] }]);
    expect(index.size).toBe(0);
  });

  it("returns an empty map for no spaces", () => {
    expect(buildFolderIndex([]).size).toBe(0);
  });
});

describe("toDriveFileItem", () => {
  const index = buildFolderIndex(SPACES);

  it("maps a file in a space folder", () => {
    expect(toDriveFileItem(raw(), index)).toEqual({
      id: "f1",
      name: "Đề cương",
      kind: "doc",
      url: "https://docs.google.com/document/d/f1/edit",
      modifiedAt: "2026-11-27T08:00:00.000Z",
      spaceId: "s1",
      projectId: null,
      spaceName: "Học tập",
      projectName: null,
      shortcut: false,
    });
  });

  it("maps a file in a project folder to both project and space", () => {
    const result = toDriveFileItem(raw({ parents: ["fp1"], mimeType: SHEET_MIME }), index);
    expect(result).toMatchObject({ kind: "sheet", spaceId: "s1", projectId: "p1", spaceName: "Học tập", projectName: "Luận văn" });
  });

  it("prefers the project folder over the space folder", () => {
    expect(toDriveFileItem(raw({ parents: ["fs1", "fp1"] }), index)).toMatchObject({ projectId: "p1" });
  });

  it("takes the first matching parent when several projects match", () => {
    expect(toDriveFileItem(raw({ parents: ["outside", "fp3", "fp1"] }), index)).toMatchObject({ projectId: "p3", spaceId: "s2" });
  });

  it.each([
    ["no id", { id: undefined }],
    ["null id", { id: null }],
    ["empty id", { id: "" }],
    ["unknown mime", { mimeType: "application/pdf" }],
    ["missing mime", { mimeType: null }],
    ["outside Zest Desk", { parents: ["other"] }],
    ["no parents", { parents: null }],
    ["empty parents", { parents: [] }],
    ["missing modifiedTime", { modifiedTime: null }],
    ["empty modifiedTime", { modifiedTime: "" }],
  ])("returns null for %s", (_label, overrides) => {
    expect(toDriveFileItem(raw(overrides), index)).toBeNull();
  });

  it.each([
    ["javascript:alert(1)"],
    ["http://docs.google.com/document/d/f1"],
    ["https://evil.example.com/document"],
    [""],
    [null],
    [undefined],
  ])("sets url null for %j", (webViewLink) => {
    expect(toDriveFileItem(raw({ webViewLink }), index)?.url).toBeNull();
  });

  it.each([[undefined], [null], [""], ["   "]])("uses the fallback name for %j", (name) => {
    expect(toDriveFileItem(raw({ name }), index)?.name).toBe(DRIVE_FILE_UNNAMED);
  });

  it("does not modify the raw file", () => {
    const file = raw({ parents: ["fs1", "fp1"] });
    const copy = structuredClone(file);
    toDriveFileItem(file, index);
    expect(file).toEqual(copy);
  });
});

describe("mergeRecent", () => {
  it("sorts by modifiedAt desc and slices to limit", () => {
    const result = mergeRecent(
      [
        [item("a", "2026-11-01T00:00:00.000Z"), item("c", "2026-11-03T00:00:00.000Z")],
        [item("b", "2026-11-02T00:00:00.000Z")],
      ],
      2,
    );
    expect(result.map((file) => file.id)).toEqual(["c", "b"]);
  });

  it("removes duplicate ids across lists", () => {
    const a = item("a", "2026-11-01T00:00:00.000Z");
    const result = mergeRecent([[a], [{ ...a }], [item("b", "2026-11-02T00:00:00.000Z")]], 10);
    expect(result.map((file) => file.id)).toEqual(["b", "a"]);
  });

  it("returns an empty list for empty input or zero limit", () => {
    expect(mergeRecent([], 5)).toEqual([]);
    expect(mergeRecent([[], []], 5)).toEqual([]);
    expect(mergeRecent([[item("a", "2026-11-01T00:00:00.000Z")]], 0)).toEqual([]);
  });

  it("does not modify the input lists", () => {
    const list = [item("a", "2026-11-01T00:00:00.000Z"), item("b", "2026-11-02T00:00:00.000Z")];
    mergeRecent([list], 1);
    expect(list.map((file) => file.id)).toEqual(["a", "b"]);
  });
});

describe("toDriveFileName", () => {
  it("keeps a normal name", () => {
    expect(toDriveFileName("Biên bản họp")).toBe("Biên bản họp");
  });

  it("trims and collapses whitespace", () => {
    expect(toDriveFileName("  Kế   hoạch \t Q1  ")).toBe("Kế hoạch Q1");
  });

  it("replaces control and invisible characters", () => {
    expect(toDriveFileName("Báo\u0000cáo\n\u200Bnăm")).toBe("Báo cáo năm");
  });

  it("falls back to the default name when empty after cleaning", () => {
    expect(toDriveFileName("")).toBe(DEFAULT_DRIVE_FILE_NAME);
    expect(toDriveFileName("   ")).toBe(DEFAULT_DRIVE_FILE_NAME);
    expect(toDriveFileName("\u0000\u0007\u200B")).toBe(DEFAULT_DRIVE_FILE_NAME);
  });

  it("cuts long names to 200 code points", () => {
    expect(Array.from(toDriveFileName("😀".repeat(250)))).toHaveLength(200);
  });
});

describe("driveEditUrl", () => {
  it.each([
    ["doc", `https://docs.google.com/document/d/${TARGET_ID}/edit`],
    ["sheet", `https://docs.google.com/spreadsheets/d/${TARGET_ID}/edit`],
  ] as const)("builds the edit URL for %s", (kind, expected) => {
    const url = driveEditUrl(kind, TARGET_ID);
    expect(url).toBe(expected);
    expect(isDriveUrl(url ?? "")).toBe(true);
  });

  it.each([[""], ["   "], ["short"], ["a/b/c/d/e/f/g"], ["abcdefghij?x=1"], ["abcdefghij#x"], ["abc def ghij"], ["x".repeat(129)], ["abcdefghij\u0000"]])(
    "returns null for id %j",
    (id) => {
      expect(driveEditUrl("doc", id)).toBeNull();
    },
  );
});

describe("buildShortcutLookupQuery", () => {
  it("looks up non-trashed shortcuts to the target", () => {
    expect(buildShortcutLookupQuery(TARGET_ID)).toBe(
      `mimeType='${SHORTCUT_MIME}' and shortcutDetails.targetId='${TARGET_ID}' and trashed=false`,
    );
  });

  it("does not combine with an `in parents` clause (Drive returns 400 Invalid Value)", () => {
    expect(buildShortcutLookupQuery(TARGET_ID)).not.toContain("in parents");
  });

  it("escapes ' and \\ in the target id", () => {
    expect(buildShortcutLookupQuery("a'b\\c")).toBe(
      `mimeType='${SHORTCUT_MIME}' and shortcutDetails.targetId='a\\'b\\\\c' and trashed=false`,
    );
  });
});

describe("pickRawDriveFile", () => {
  it("keeps only the requested fields", () => {
    const file = {
      ...shortcut(),
      kind: "drive#file",
      owners: [{ emailAddress: "a@example.com" }],
      shortcutDetails: { targetId: TARGET_ID, targetMimeType: DOC_MIME, targetResourceKey: "rk" },
    };
    expect(pickRawDriveFile(file)).toEqual({
      id: "sc1",
      name: "Báo cáo gốc",
      mimeType: SHORTCUT_MIME,
      modifiedTime: "2026-11-27T08:00:00.000Z",
      webViewLink: "https://drive.google.com/file/d/sc1/view",
      parents: ["fs1"],
      shortcutDetails: { targetId: TARGET_ID, targetMimeType: DOC_MIME },
    });
  });

  it("omits shortcutDetails for a normal file", () => {
    const picked = pickRawDriveFile({ ...raw(), size: "123" } as never);
    expect(picked).toEqual(raw());
    expect("shortcutDetails" in picked).toBe(false);
  });

  it("does not modify the input", () => {
    const details = { targetId: TARGET_ID, targetMimeType: DOC_MIME };
    const file = shortcut({ shortcutDetails: details });
    const copy = structuredClone(file);
    const picked = pickRawDriveFile(file);
    expect(file).toEqual(copy);
    expect(picked.shortcutDetails).not.toBe(details);
  });
});

describe("toDriveFileItem with shortcuts", () => {
  const index = buildFolderIndex(SPACES);

  it("hides existing Slides, as a file or behind a shortcut", () => {
    const target = { targetId: TARGET_ID, targetMimeType: SLIDE_MIME };
    expect(toDriveFileItem(shortcut({ shortcutDetails: target }), index)).toBeNull();
    expect(toDriveFileItem(shortcut({ mimeType: SLIDE_MIME, shortcutDetails: null }), index)).toBeNull();
  });

  it.each([
    ["doc", DOC_MIME],
    ["sheet", SHEET_MIME],
  ] as const)("maps a shortcut to a %s by target mime", (kind, targetMimeType) => {
    const result = toDriveFileItem(shortcut({ shortcutDetails: { targetId: TARGET_ID, targetMimeType } }), index);
    expect(result).toEqual({
      id: "sc1",
      name: "Báo cáo gốc",
      kind,
      url: driveEditUrl(kind, TARGET_ID),
      modifiedAt: "2026-11-27T08:00:00.000Z",
      spaceId: "s1",
      projectId: null,
      spaceName: "Học tập",
      projectName: null,
      shortcut: true,
    });
    expect(isDriveUrl(result?.url ?? "")).toBe(true);
  });

  it("does not use the shortcut webViewLink", () => {
    expect(toDriveFileItem(shortcut(), index)?.url).toBe(`https://docs.google.com/document/d/${TARGET_ID}/edit`);
  });

  it.each([
    ["PDF target", { shortcutDetails: { targetId: TARGET_ID, targetMimeType: "application/pdf" } }],
    ["folder target", { shortcutDetails: { targetId: TARGET_ID, targetMimeType: "application/vnd.google-apps.folder" } }],
    ["shortcut target", { shortcutDetails: { targetId: TARGET_ID, targetMimeType: SHORTCUT_MIME } }],
    ["missing target mime", { shortcutDetails: { targetId: TARGET_ID } }],
    ["missing shortcutDetails", { shortcutDetails: undefined }],
    ["null shortcutDetails", { shortcutDetails: null }],
    ["outside Zest Desk", { parents: ["other"] }],
  ])("returns null for %s", (_label, overrides) => {
    expect(toDriveFileItem(shortcut(overrides), index)).toBeNull();
  });

  it.each([[undefined], [""], ["bad/id"], ["short"]])("sets url null for target id %j", (targetId) => {
    const result = toDriveFileItem(shortcut({ shortcutDetails: { targetId, targetMimeType: SHEET_MIME } }), index);
    expect(result).toMatchObject({ kind: "sheet", url: null, shortcut: true });
  });

  it("ignores shortcutDetails on a normal file", () => {
    const result = toDriveFileItem(raw({ shortcutDetails: { targetId: TARGET_ID, targetMimeType: SHEET_MIME } }), index);
    expect(result).toMatchObject({ kind: "doc", url: "https://docs.google.com/document/d/f1/edit", shortcut: false });
  });
});

describe("isDriveFileItem", () => {
  const valid = { ...item("a", "2026-11-01T00:00:00.000Z"), url: "https://docs.google.com/document/d/a/edit" };

  it("accepts a valid item, with or without url / project", () => {
    expect(isDriveFileItem(valid)).toBe(true);
    expect(isDriveFileItem({ ...valid, url: null, shortcut: true })).toBe(true);
    expect(isDriveFileItem({ ...valid, projectId: "p1", projectName: "Luận văn" })).toBe(true);
  });

  it("accepts targetMissing true / false / absent / undefined", () => {
    expect(isDriveFileItem({ ...valid, shortcut: true, targetMissing: true })).toBe(true);
    expect(isDriveFileItem({ ...valid, shortcut: true, targetMissing: false })).toBe(true);
    expect(isDriveFileItem({ ...valid, targetMissing: undefined })).toBe(true);
    expect("targetMissing" in valid).toBe(false);
  });

  it.each([[null], [undefined], ["x"], [1], [[]]])("rejects non-object %j", (value) => {
    expect(isDriveFileItem(value)).toBe(false);
  });

  it.each([
    ["missing shortcut", { shortcut: undefined }],
    ["string shortcut", { shortcut: "false" }],
    ["unknown kind", { kind: "pdf" }],
    ["inherited kind", { kind: "toString" }],
    ["non-Drive url", { url: "javascript:alert(1)" }],
    ["http url", { url: "http://docs.google.com/document/d/a" }],
    ["numeric id", { id: 1 }],
    ["missing name", { name: undefined }],
    ["missing modifiedAt", { modifiedAt: undefined }],
    ["missing spaceId", { spaceId: undefined }],
    ["missing spaceName", { spaceName: undefined }],
    ["undefined projectId", { projectId: undefined }],
    ["numeric projectName", { projectName: 2 }],
    ["string targetMissing", { targetMissing: "true" }],
    ["null targetMissing", { targetMissing: null }],
    ["numeric targetMissing", { targetMissing: 1 }],
  ])("rejects %s", (_label, overrides) => {
    expect(isDriveFileItem({ ...valid, ...overrides })).toBe(false);
  });
});

describe("driveTargetId", () => {
  const sc = (url: string | null): DriveFileItem => ({ ...item("sc1-shortcut", "2026-11-01T00:00:00.000Z"), url, shortcut: true });

  it("file thường → id của chính nó (bỏ qua url)", () => {
    const file = { ...item("f1-regular", "2026-11-01T00:00:00.000Z"), url: `https://docs.google.com/document/d/${TARGET_ID}/edit` };
    expect(driveTargetId(file)).toBe("f1-regular");
    expect(driveTargetId({ ...file, url: null })).toBe("f1-regular");
  });

  it.each(["doc", "sheet"] as const)("lối tắt %s → id đích lấy từ url do driveEditUrl dựng", (kind) => {
    expect(driveTargetId(sc(driveEditUrl(kind, TARGET_ID)))).toBe(TARGET_ID);
  });

  it.each([
    ["không có /edit", `https://docs.google.com/document/d/${TARGET_ID}`],
    ["có query", `https://docs.google.com/spreadsheets/d/${TARGET_ID}/edit?usp=sharing`],
    ["có fragment", `https://docs.google.com/document/d/${TARGET_ID}/edit#heading=h.1`],
  ])("lối tắt, url %s → vẫn suy được id đích", (_label, url) => {
    expect(driveTargetId(sc(url))).toBe(TARGET_ID);
  });

  it.each([
    ["url null", null],
    ["drive.google.com/file", `https://drive.google.com/file/d/${TARGET_ID}/view`],
    ["host giả", `https://docs.google.com.evil.test/document/d/${TARGET_ID}/edit`],
    ["host khác", `https://example.com/document/d/${TARGET_ID}/edit`],
    ["http", `http://docs.google.com/document/d/${TARGET_ID}/edit`],
    ["loại lạ", `https://docs.google.com/forms/d/${TARGET_ID}/edit`],
    ["thiếu /d/", `https://docs.google.com/document/${TARGET_ID}/edit`],
    ["id quá ngắn", "https://docs.google.com/document/d/short/edit"],
    ["id ký tự lạ", "https://docs.google.com/document/d/abc%20defghij/edit"],
    ["id rỗng", "https://docs.google.com/document/d//edit"],
    ["lồng đường dẫn", `https://docs.google.com/a/x/document/d/${TARGET_ID}/edit`],
    ["không phải URL", "javascript:alert(1)"],
    ["chuỗi rỗng", ""],
    ["khoảng trắng", "   "],
  ])("lối tắt, %s → null", (_label, url) => {
    expect(driveTargetId(sc(url))).toBeNull();
  });

  it("không mutate input", () => {
    const file = Object.freeze(sc(driveEditUrl("doc", TARGET_ID)));
    const snapshot = { ...file };
    expect(driveTargetId(file)).toBe(TARGET_ID);
    expect(file).toEqual(snapshot);
  });
});

describe("field constants", () => {
  it("files.get trước khi bỏ gắn / khi kiểm đích", () => {
    expect(DRIVE_UNLINK_FIELDS).toBe("id,mimeType,parents,trashed");
    expect(DRIVE_TARGET_STATE_FIELDS).toBe("id,trashed");
  });
});

describe("isUnlinkableShortcut", () => {
  const allowed: ReadonlySet<string> = new Set(["fs1", "fp1"]);
  const sc = (overrides: Record<string, unknown> = {}) => ({
    mimeType: SHORTCUT_MIME,
    trashed: false,
    parents: ["fp1"],
    ...overrides,
  });

  it("lối tắt chưa trashed, có cha thuộc danh sách → true", () => {
    expect(isUnlinkableShortcut(sc(), allowed)).toBe(true);
    expect(isUnlinkableShortcut(sc({ parents: ["other", "fs1"] }), allowed)).toBe(true);
    expect(isUnlinkableShortcut(sc({ trashed: undefined }), allowed)).toBe(true);
    expect(isUnlinkableShortcut(sc({ trashed: null }), allowed)).toBe(true);
  });

  it.each([
    ["file thường", { mimeType: DOC_MIME }],
    ["thiếu mimeType", { mimeType: undefined }],
    ["mimeType null", { mimeType: null }],
    ["đã trashed", { trashed: true }],
    ["cha ngoài danh sách", { parents: ["other"] }],
    ["không có cha", { parents: [] }],
    ["parents null", { parents: null }],
    ["thiếu parents", { parents: undefined }],
  ])("%s → false", (_label, overrides) => {
    expect(isUnlinkableShortcut(sc(overrides), allowed)).toBe(false);
  });

  it("danh sách thư mục rỗng → false", () => {
    expect(isUnlinkableShortcut(sc(), new Set())).toBe(false);
  });

  it("không mutate input", () => {
    const value = Object.freeze(sc({ parents: Object.freeze(["fp1"]) }));
    const snapshot = JSON.stringify(value);
    isUnlinkableShortcut(value, allowed);
    expect(JSON.stringify(value)).toBe(snapshot);
  });
});

describe("withTargetState", () => {
  const AT = "2026-11-01T00:00:00.000Z";
  const OTHER_TARGET = "2ZyX_wvu-TSRqpo";
  const sc = (id: string, target: string): DriveFileItem => ({
    ...item(id, AT),
    url: driveEditUrl("doc", target),
    shortcut: true,
  });

  it("chỉ đặt cờ cho lối tắt có đích trong tập", () => {
    const missing = sc("sc1", TARGET_ID);
    const fine = sc("sc2", OTHER_TARGET);
    const result = withTargetState([missing, fine], new Set([TARGET_ID]));
    expect(result).toEqual([{ ...missing, targetMissing: true }, fine]);
    expect(result[1]).not.toHaveProperty("targetMissing");
  });

  it("file thường có id trùng id đích → không đặt cờ", () => {
    const regular = item(TARGET_ID, AT);
    const result = withTargetState([regular], new Set([TARGET_ID]));
    expect(result).toEqual([regular]);
    expect(result[0]).not.toHaveProperty("targetMissing");
  });

  it("lối tắt không suy được id đích → không đặt cờ", () => {
    const broken = { ...sc("sc3", TARGET_ID), url: null };
    expect(withTargetState([broken], new Set([TARGET_ID]))[0]).not.toHaveProperty("targetMissing");
  });

  it("tập rỗng → các item như cũ; danh sách rỗng → mảng rỗng", () => {
    const items = [sc("sc1", TARGET_ID), item("f1", AT)];
    expect(withTargetState(items, new Set())).toEqual(items);
    expect(withTargetState([], new Set([TARGET_ID]))).toEqual([]);
  });

  it("không mutate input, trả mảng mới", () => {
    const first = Object.freeze(sc("sc1", TARGET_ID));
    const items = Object.freeze([first, Object.freeze(item("f1", AT))]);
    const snapshot = JSON.stringify(items);
    const result = withTargetState(items, new Set([TARGET_ID]));
    expect(result).not.toBe(items);
    expect(JSON.stringify(items)).toBe(snapshot);
    expect(first).not.toHaveProperty("targetMissing");
    expect(result[0]).not.toBe(first);
  });
});
