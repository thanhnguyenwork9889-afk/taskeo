import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  API_ACTIVITIES_QUERY_KEY,
  API_SPACES_QUERY_KEY,
  API_TASKS_QUERY_KEY,
  DRIVE_FILES_QUERY_KEY,
  WORKSPACE_QUERY_KEYS,
  apiProjectsQueryKey,
  driveFileListKeys,
  driveFilesQueryKey,
  workspaceKeysToInvalidate,
  type WorkspaceWriteKind,
} from "./query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "@/modules/search/services/search-query";

/** `a` là tiền tố của `b`? So từng phần tử qua JSON để không phụ thuộc kiểu tham chiếu. */
function isPrefixOf(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length <= b.length && a.every((part, index) => JSON.stringify(part) === JSON.stringify(b[index]));
}

describe("query keys", () => {
  it("DRIVE_FILES_QUERY_KEY là tiền tố của key danh sách file", () => {
    const params = { spaceId: "s1", limit: 5 };
    const key = driveFilesQueryKey(params);
    expect(key).toEqual(["drive-files", params]);
    expect(key.slice(0, DRIVE_FILES_QUERY_KEY.length)).toEqual([...DRIVE_FILES_QUERY_KEY]);
  });

  it("key không gian cố định, key dự án theo spaceId", () => {
    expect(API_SPACES_QUERY_KEY).toEqual(["api-spaces"]);
    expect(apiProjectsQueryKey("s1")).toEqual(["api-spaces", "s1", "projects"]);
    expect(apiProjectsQueryKey("s1").slice(0, 1)).toEqual([...API_SPACES_QUERY_KEY]);
  });
});

describe("khoá dùng chung ở đây vs khoá riêng của hộp thoại tìm kiếm", () => {
  // Ca cũ của P5 ở chỗ này khẳng định **sự trùng khoá** là chủ ý: hộp thoại tìm kiếm gọi
  // `driveFilesQueryKey({ limit: 100 })` để chung một bản cache với trang `/docs`, và
  // `API_TASKS_QUERY_KEY` được chuyển sang file này để chung cache với thẻ Hoạt động.
  // Review R1 cho thấy đó là bug: TanStack giữ **một** bản options cho mỗi khoá, nên hai bên khác
  // `queryFn` / `retry` / lớp lỗi thì fetcher nào chạy là không xác định và `error` chảy sang cả
  // hai bên (mọi `instanceof` bắt chéo thành `false`). Nay khẳng định điều ngược lại.
  it("khoá của hộp thoại tìm kiếm không trùng khoá nào ở đây", () => {
    const docsFiles = driveFilesQueryKey({ kind: undefined, limit: 100 });
    expect(hashKey(SEARCH_FILES_QUERY_KEY)).not.toBe(hashKey(docsFiles));
    expect(isPrefixOf([...DRIVE_FILES_QUERY_KEY], SEARCH_FILES_QUERY_KEY)).toBe(false);
    expect(hashKey(SEARCH_SPACES_QUERY_KEY)).not.toBe(hashKey(API_SPACES_QUERY_KEY));
    expect(isPrefixOf([...API_SPACES_QUERY_KEY], SEARCH_SPACES_QUERY_KEY)).toBe(false);
    expect(hashKey(SEARCH_TASKS_QUERY_KEY)).not.toBe(hashKey(API_TASKS_QUERY_KEY));
    expect(isPrefixOf([...API_TASKS_QUERY_KEY], SEARCH_TASKS_QUERY_KEY)).toBe(false);
  });

  it("danh sách export chốt cứng (T029 thêm khoá thẻ Hoạt động + workspace, T037 thêm driveFileListKeys)", async () => {
    const queryKeys: Record<string, unknown> = await import("./query-keys");
    expect(Object.keys(queryKeys).sort()).toEqual([
      "API_ACTIVITIES_QUERY_KEY",
      "API_SPACES_QUERY_KEY",
      "API_TASKS_QUERY_KEY",
      "DRIVE_FILES_QUERY_KEY",
      "WORKSPACE_QUERY_KEYS",
      "apiProjectsQueryKey",
      "driveFileListKeys",
      "driveFilesQueryKey",
      "workspaceKeysToInvalidate",
    ]);
  });
});

describe("driveFilesQueryKey — băm ổn định giữa các dạng tham số", () => {
  // `hashKey` sắp khoá rồi `JSON.stringify`, nên thuộc tính `undefined` bị bỏ: `/docs` gọi
  // `{ kind: kind ?? undefined, limit: 100 }` khi chưa chọn loại nào, và ca này chốt cách băm đó
  // để `{ kind: undefined }` không âm thầm tách thành một bản cache thứ hai. Từ T023 **không còn**
  // bên nào gọi `{ limit: 100 }` trần (hộp thoại tìm kiếm đã chuyển sang khoá riêng `["search",…]`),
  // nên đây là ca chốt hành vi của TanStack, không phải chốt việc chia cache giữa hai bên.
  it("{ limit: 100 } băm ra cùng khoá với { kind: undefined, limit: 100 }", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).toBe(hashKey(driveFilesQueryKey({ kind: undefined, limit: 100 })));
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).toBe('["drive-files",{"limit":100}]');
  });

  it("chọn một loại tài liệu → khoá khác", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).not.toBe(hashKey(driveFilesQueryKey({ kind: "doc", limit: 100 })));
  });

  it("đổi limit → khoá khác (thẻ Tài liệu gần đây dùng limit 20)", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).not.toBe(hashKey(driveFilesQueryKey({ limit: 20 })));
  });
});

describe("apiProjectsQueryKey", () => {
  // Hai khoá dễ lẫn: dự án **của một không gian** (`GET /api/spaces/[id]/projects`, T017) nằm dưới
  // tiền tố `api-spaces`, còn toàn bộ dự án của người dùng (`GET /api/projects`, T023) là khoá
  // riêng của hộp thoại tìm kiếm. Trùng cache là bug thật: danh sách toàn bộ sẽ hiện ra trong
  // combobox của một không gian.
  it("không đụng khoá dự án của hộp thoại tìm kiếm", () => {
    for (const spaceId of ["s1", "projects", ""]) {
      const perSpace = apiProjectsQueryKey(spaceId);
      expect(hashKey(perSpace)).not.toBe(hashKey(SEARCH_PROJECTS_QUERY_KEY));
      expect(isPrefixOf(perSpace, [...SEARCH_PROJECTS_QUERY_KEY])).toBe(false);
      expect(isPrefixOf([...SEARCH_PROJECTS_QUERY_KEY], perSpace)).toBe(false);
    }
  });
});

describe("khoá thẻ Hoạt động (T022) chuyển về đây ở T029", () => {
  it("giá trị không đổi", () => {
    expect(API_TASKS_QUERY_KEY).toEqual(["api-tasks"]);
    expect(API_ACTIVITIES_QUERY_KEY).toEqual(["api-activities"]);
  });
});

/** Mọi khoá gốc đang có trong repo mà khoá workspace không được trùng / làm tiền tố. */
const OTHER_KEYS: readonly (readonly unknown[])[] = [
  API_TASKS_QUERY_KEY,
  API_ACTIVITIES_QUERY_KEY,
  API_SPACES_QUERY_KEY,
  apiProjectsQueryKey("s1"),
  DRIVE_FILES_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_TASKS_QUERY_KEY,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_FILES_QUERY_KEY,
  ["drive-storage"],
  ["calendar-today"],
  ["calendar-range"],
];

describe("WORKSPACE_QUERY_KEYS", () => {
  const workspaceKeys = Object.values(WORKSPACE_QUERY_KEYS);

  it("giá trị cố định dưới tiền tố workspace", () => {
    expect(WORKSPACE_QUERY_KEYS).toEqual({
      spaces: ["workspace", "spaces"],
      projects: ["workspace", "projects"],
      tasks: ["workspace", "tasks"],
      activities: ["workspace", "activities"],
    });
  });

  it("bốn khoá đôi một khác nhau và không khoá nào là tiền tố của khoá khác", () => {
    expect(new Set(workspaceKeys.map((key) => hashKey(key))).size).toBe(4);
    for (const a of workspaceKeys) {
      for (const b of workspaceKeys) {
        if (a !== b) expect(isPrefixOf(a, b)).toBe(false);
      }
    }
  });

  it("không trùng và không lồng tiền tố với khoá nào khác (khác queryFn / lớp lỗi)", () => {
    for (const ours of workspaceKeys) {
      for (const theirs of OTHER_KEYS) {
        expect(hashKey(ours)).not.toBe(hashKey(theirs));
        expect(isPrefixOf(ours, theirs)).toBe(false);
        expect(isPrefixOf(theirs, ours)).toBe(false);
      }
    }
  });
});

describe("workspaceKeysToInvalidate", () => {
  /** Các loại ghi mà server ghi Activity (T044: gắn / bỏ gắn file công việc cũng ghi `task_updated`). */
  const LOGGED_KINDS: WorkspaceWriteKind[] = ["space", "space-delete", "project", "project-delete", "task", "task-files"];
  const KINDS: WorkspaceWriteKind[] = LOGGED_KINDS;
  const hashes = (kind: WorkspaceWriteKind) => workspaceKeysToInvalidate(kind).map((key) => hashKey(key));
  const has = (kind: WorkspaceWriteKind, key: readonly unknown[]) => hashes(kind).includes(hashKey(key));

  it("mọi loại có ghi Activity đều làm mới hoạt động workspace", () => {
    for (const kind of LOGGED_KINDS) expect(has(kind, WORKSPACE_QUERY_KEYS.activities)).toBe(true);
  });

  it("không loại nào có khoá lặp", () => {
    for (const kind of KINDS) expect(new Set(hashes(kind)).size).toBe(hashes(kind).length);
  });

  it("task-files (T033, T044): công việc + hoạt động của workspace và của thẻ Hoạt động", () => {
    expect(workspaceKeysToInvalidate("task-files")).toEqual([
      ["workspace", "tasks"],
      ["workspace", "activities"],
      ["api-tasks"],
      ["api-activities"],
    ]);
    expect(has("task-files", WORKSPACE_QUERY_KEYS.tasks)).toBe(true);
    expect(has("task-files", API_TASKS_QUERY_KEY)).toBe(true);
  });

  it("task-files (T044): làm mới hai khoá activities vì server ghi task_updated khi gắn / bỏ gắn file", () => {
    expect(has("task-files", WORKSPACE_QUERY_KEYS.activities)).toBe(true);
    expect(has("task-files", API_ACTIVITIES_QUERY_KEY)).toBe(true);
  });

  it("task-files: không làm mới file Drive hay tìm kiếm (chỉ đổi Task.linkedFileIds, không đổi chỉ mục file)", () => {
    for (const key of [DRIVE_FILES_QUERY_KEY, SEARCH_FILES_QUERY_KEY, SEARCH_TASKS_QUERY_KEY, SEARCH_QUERY_KEY_PREFIX]) {
      expect(has("task-files", key)).toBe(false);
    }
  });

  it("task-files: trả mảng mới mỗi lần, không lộ hằng khoá", () => {
    const first = workspaceKeysToInvalidate("task-files") as unknown[][];
    expect(first).not.toBe(workspaceKeysToInvalidate("task-files"));
    expect(first[0]).not.toBe(WORKSPACE_QUERY_KEYS.tasks);
    expect(first[1]).not.toBe(WORKSPACE_QUERY_KEYS.activities);
    expect(first[2]).not.toBe(API_TASKS_QUERY_KEY);
    expect(first[3]).not.toBe(API_ACTIVITIES_QUERY_KEY);
    first[0].push("hỏng");
    first[3].push("hỏng");
    first.push(["lạ"]);
    expect(workspaceKeysToInvalidate("task-files")).toEqual([
      ["workspace", "tasks"],
      ["workspace", "activities"],
      ["api-tasks"],
      ["api-activities"],
    ]);
    expect(WORKSPACE_QUERY_KEYS.tasks).toEqual(["workspace", "tasks"]);
    expect(API_TASKS_QUERY_KEY).toEqual(["api-tasks"]);
    expect(API_ACTIVITIES_QUERY_KEY).toEqual(["api-activities"]);
  });

  it("space: không gian + danh sách của hộp thoại tạo tài liệu + tìm kiếm không gian", () => {
    expect(workspaceKeysToInvalidate("space")).toEqual([
      ["workspace", "spaces"],
      ["workspace", "activities"],
      ["api-spaces"],
      ["search", "spaces"],
    ]);
  });

  it("project: dự án + hoạt động (server ghi project_created) + dự án theo không gian + tìm kiếm dự án", () => {
    expect(workspaceKeysToInvalidate("project")).toEqual([
      ["workspace", "projects"],
      ["workspace", "activities"],
      ["api-activities"],
      ["api-spaces"],
      ["search", "projects"],
    ]);
    // `["api-spaces"]` là tiền tố của danh sách dự án theo không gian nên làm mới cả combobox dự án.
    expect(isPrefixOf([...API_SPACES_QUERY_KEY], apiProjectsQueryKey("s1"))).toBe(true);
  });

  it("task: công việc + hoạt động + thẻ Hoạt động T022 + tìm kiếm công việc", () => {
    expect(workspaceKeysToInvalidate("task")).toEqual([
      ["workspace", "tasks"],
      ["workspace", "activities"],
      ["api-tasks"],
      ["api-activities"],
      ["search", "tasks"],
    ]);
  });

  it("space-delete cascade: cả bốn khoá workspace, thẻ Hoạt động, toàn bộ tìm kiếm, file Drive", () => {
    for (const key of Object.values(WORKSPACE_QUERY_KEYS)) expect(has("space-delete", key)).toBe(true);
    for (const key of [API_TASKS_QUERY_KEY, API_ACTIVITIES_QUERY_KEY, API_SPACES_QUERY_KEY, SEARCH_QUERY_KEY_PREFIX, DRIVE_FILES_QUERY_KEY]) {
      expect(has("space-delete", key)).toBe(true);
    }
  });

  it("project-delete: công việc rơi về không gian nên làm mới công việc, không cần khoá không gian workspace", () => {
    for (const key of [WORKSPACE_QUERY_KEYS.projects, WORKSPACE_QUERY_KEYS.tasks, API_TASKS_QUERY_KEY, SEARCH_QUERY_KEY_PREFIX, DRIVE_FILES_QUERY_KEY]) {
      expect(has("project-delete", key)).toBe(true);
    }
    expect(has("project-delete", WORKSPACE_QUERY_KEYS.spaces)).toBe(false);
  });

  it("đổi tên không gian / dự án không làm mới file Drive (tên lấy từ workspace)", () => {
    expect(has("space", DRIVE_FILES_QUERY_KEY)).toBe(false);
    expect(has("project", DRIVE_FILES_QUERY_KEY)).toBe(false);
  });

  it("trả mảng mới mỗi lần: sửa kết quả không ảnh hưởng lần gọi sau hay hằng khoá", () => {
    const first = workspaceKeysToInvalidate("task") as unknown[][];
    first[0].push("hỏng");
    first.push(["lạ"]);
    expect(workspaceKeysToInvalidate("task")[0]).toEqual(["workspace", "tasks"]);
    expect(workspaceKeysToInvalidate("task")).toHaveLength(5);
    expect(WORKSPACE_QUERY_KEYS.tasks).toEqual(["workspace", "tasks"]);
    expect(workspaceKeysToInvalidate("task")[2]).not.toBe(API_TASKS_QUERY_KEY);
  });
});

describe("driveFileListKeys (T037)", () => {
  // Hộp thoại Ctrl+K giữ khoá riêng `["search","files"]` (T023 · R1), nên invalidate mỗi tiền tố
  // `drive-files` từng để danh sách Tài liệu của hộp thoại trễ tới 60 s. Nguồn này liệt kê cả hai.
  const keys = () => driveFileListKeys() as unknown[][];

  it("đúng hai khoá: tiền tố drive-files và khoá file của hộp thoại tìm kiếm", () => {
    expect(driveFileListKeys()).toEqual([["drive-files"], ["search", "files"]]);
  });

  it("trả mảng mới mỗi lần: sửa kết quả không ảnh hưởng lần gọi sau hay hằng khoá", () => {
    const first = keys();
    expect(first).not.toBe(driveFileListKeys());
    expect(first[0]).not.toBe(DRIVE_FILES_QUERY_KEY);
    expect(first[1]).not.toBe(SEARCH_FILES_QUERY_KEY);
    first[0].push("hỏng");
    first[1].push("hỏng");
    first.push(["lạ"]);
    expect(driveFileListKeys()).toEqual([["drive-files"], ["search", "files"]]);
    expect(DRIVE_FILES_QUERY_KEY).toEqual(["drive-files"]);
    expect(SEARCH_FILES_QUERY_KEY).toEqual(["search", "files"]);
  });

  it("khớp tiền tố danh sách file của /docs và của hộp thoại tìm kiếm", () => {
    const docsFiles = driveFilesQueryKey({ kind: undefined, limit: 100 });
    expect(keys().some((key) => isPrefixOf(key, docsFiles))).toBe(true);
    expect(keys().some((key) => isPrefixOf(key, SEARCH_FILES_QUERY_KEY))).toBe(true);
  });

  it("không làm mới công việc / không gian / dự án của hộp thoại tìm kiếm", () => {
    for (const other of [SEARCH_TASKS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY]) {
      for (const key of keys()) expect(isPrefixOf(key, other)).toBe(false);
    }
    const hashes = keys().map((key) => hashKey(key));
    expect(hashes).not.toContain(hashKey(SEARCH_QUERY_KEY_PREFIX));
  });
});
