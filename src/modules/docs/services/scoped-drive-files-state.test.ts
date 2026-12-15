import { describe, expect, it } from "vitest";
import { driveFilesQueryKey } from "@/shared/constants/query-keys";
import type { DriveFileItem } from "@/shared/types/types";
import type { DriveFilesViewState } from "./drive-files-state";
import {
  driveFileCountLabel,
  SCOPED_FILES_LIMIT,
  scopedDriveFilesParams,
  scopedFileSubtitle,
  type DriveFileScope,
} from "./scoped-drive-files-state";

const SPACE: DriveFileScope = { kind: "space", spaceId: "space-1" };
const PROJECT: DriveFileScope = { kind: "project", projectId: "project-1" };

const FILE: DriveFileItem = {
  id: "f1",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
  modifiedAt: "2026-12-01T09:00:00.000Z",
  spaceId: "space-1",
  projectId: "project-1",
  spaceName: "Marketing",
  projectName: "Ra mắt",
  shortcut: false,
};

describe("scopedDriveFilesParams", () => {
  it("phạm vi không gian → { spaceId, limit: 100 }", () => {
    expect(SCOPED_FILES_LIMIT).toBe(100);
    expect(scopedDriveFilesParams(SPACE)).toEqual({ spaceId: "space-1", limit: 100 });
  });

  it("phạm vi dự án → { projectId, limit: 100 }, không có spaceId", () => {
    const params = scopedDriveFilesParams(PROJECT);
    expect(params).toEqual({ projectId: "project-1", limit: 100 });
    expect("spaceId" in params).toBe(false);
  });

  it("hai lần gọi cho cùng phạm vi → cùng query key (thứ tự key ổn định)", () => {
    const a = JSON.stringify(driveFilesQueryKey(scopedDriveFilesParams({ kind: "space", spaceId: "s" })));
    const b = JSON.stringify(driveFilesQueryKey(scopedDriveFilesParams({ spaceId: "s", kind: "space" })));
    expect(a).toBe(b);
    expect(Object.keys(scopedDriveFilesParams(SPACE))).toEqual(["spaceId", "limit"]);
    expect(Object.keys(scopedDriveFilesParams(PROJECT))).toEqual(["projectId", "limit"]);
  });

  it("không sửa object phạm vi đầu vào", () => {
    const scope: DriveFileScope = { kind: "space", spaceId: "s" };
    const frozen = Object.freeze({ ...scope });
    scopedDriveFilesParams(frozen);
    expect(frozen).toEqual(scope);
  });
});

describe("scopedFileSubtitle", () => {
  it("không gian, file thuộc dự án → tên dự án", () => {
    expect(scopedFileSubtitle(FILE, SPACE)).toBe("Ra mắt");
  });

  it("không gian, file nằm thẳng trong thư mục không gian → 'Không gắn dự án'", () => {
    expect(scopedFileSubtitle({ ...FILE, projectId: null, projectName: null }, SPACE)).toBe("Không gắn dự án");
  });

  it("dự án, file thường → 'Tài liệu Drive'", () => {
    expect(scopedFileSubtitle(FILE, PROJECT)).toBe("Tài liệu Drive");
  });

  it("dự án, lối tắt → 'Gắn từ Drive'", () => {
    expect(scopedFileSubtitle({ ...FILE, shortcut: true }, PROJECT)).toBe("Gắn từ Drive");
  });

  it("dự án, file không tên dự án vẫn theo cờ lối tắt", () => {
    expect(scopedFileSubtitle({ ...FILE, projectName: null }, PROJECT)).toBe("Tài liệu Drive");
  });
});

describe("driveFileCountLabel", () => {
  it.each<[DriveFilesViewState, number, string]>([
    ["list", 3, "3"],
    ["list", 99, "99"],
    ["list", 100, "100+"],
    ["empty", 0, "0"],
    ["loading", 0, "–"],
    ["loading", 5, "–"],
    ["error", 0, "–"],
    ["error", 4, "–"],
    ["connect", 2, "–"],
    ["demo", 7, "–"],
  ])("%s, tổng %i → %s", (state, total, expected) => {
    expect(driveFileCountLabel(state, total)).toBe(expected);
  });

  it("rỗng sau lọc tìm kiếm nhưng tổng còn file → vẫn hiện tổng", () => {
    expect(driveFileCountLabel("empty", 4)).toBe("4");
  });
});
