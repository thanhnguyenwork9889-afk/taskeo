import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { driveFilesQueryKey } from "@/shared/constants/query-keys";
import type { DriveFileCounts, DriveFileItem } from "@/shared/types/types";
import {
  scopedCountLabel,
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

  // `hashKey` của TanStack sắp khoá object theo thứ tự chữ cái, nên so với bản viết tay ở thứ tự khác:
  // đỏ nếu hàm thêm / bớt / đổi tên một tham số (khi đó danh sách và số đếm không còn chung khoá làm mới).
  it("khoá query của phạm vi khớp đúng { spaceId | projectId, limit } viết tay ở thứ tự khác", () => {
    const key = (scope: DriveFileScope) => hashKey(driveFilesQueryKey(scopedDriveFilesParams(scope)));
    expect(key(SPACE)).toBe(hashKey(driveFilesQueryKey({ limit: 100, spaceId: "space-1" })));
    expect(key(PROJECT)).toBe(hashKey(driveFilesQueryKey({ limit: 100, projectId: "project-1" })));
    expect(key(SPACE)).not.toBe(key({ kind: "space", spaceId: "space-2" }));
    expect(key(SPACE)).not.toBe(key(PROJECT));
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

describe("scopedCountLabel", () => {
  const space = (id: string): DriveFileScope => ({ kind: "space", spaceId: id });
  const project = (id: string): DriveFileScope => ({ kind: "project", projectId: id });
  const counts: DriveFileCounts = {
    spaces: { s1: { count: 3, capped: false }, s2: { count: 100, capped: true }, s0: { count: 0, capped: false } },
    projects: { p1: { count: 7, capped: false } },
  };

  it("không gian có số → số đó; capped → 'N+'; 0 → '0'", () => {
    expect(scopedCountLabel(counts, space("s1"))).toBe("3");
    expect(scopedCountLabel(counts, space("s2"))).toBe("100+");
    expect(scopedCountLabel(counts, space("s0"))).toBe("0");
  });

  it("dự án đọc từ projects, không lẫn với spaces", () => {
    expect(scopedCountLabel(counts, project("p1"))).toBe("7");
    expect(scopedCountLabel(counts, project("s1"))).toBe("–");
  });

  it("thiếu khỏi bản đồ (bị bỏ vì vượt trần) → '–'", () => {
    expect(scopedCountLabel(counts, space("zzz"))).toBe("–");
  });

  it("id trùng tên thuộc tính của Object (constructor) → '–'", () => {
    expect(scopedCountLabel(counts, space("constructor"))).toBe("–");
  });

  it("chưa có dữ liệu → '–'", () => {
    expect(scopedCountLabel(undefined, space("s1"))).toBe("–");
  });
});
