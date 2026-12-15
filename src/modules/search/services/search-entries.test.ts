import { describe, expect, it } from "vitest";
import { searchEntries } from "@/shared/utils/search";
import {
  FILE_NOT_DRIVE_URL_REASON,
  FILE_NO_URL_REASON,
  TASK_QUERY_PARAM,
  driveFileSearchEntry,
  fileSearchTarget,
  projectSearchEntry,
  searchEntriesFromApi,
  searchEntriesFromWorkspace,
  spaceSearchEntry,
  taskSearchEntry,
  workspaceFileSearchEntry,
} from "@/modules/search/services/search-entries";
import type { DriveFileItem, Space, Task, WorkspaceFile, WorkspaceState } from "@/shared/types/types";

// Mapper dữ liệu nghiệp vụ → `SearchEntry` (T023 · P2). Ba luật dễ sai nhất được ghim ở đây:
//   - `id` phải đi qua `encodeURIComponent`: id có khoảng trắng / `/` / `?` / `#` mà nối thẳng
//     vào href sẽ vỡ đường dẫn hoặc đẻ thêm tham số;
//   - file chỉ mở được khi `url` là liên kết Drive **https**; mọi trường hợp khác là `none`
//     kèm lý do đọc được (mọi file mẫu ở chế độ demo đều `url: null`);
//   - mô tả rỗng → **không có khoá** `subtitle` (chứ không phải `subtitle: ""`).

/** Gốc giả để đọc href bằng `URL` — href do mapper sinh ra luôn là đường dẫn tương đối. */
const ORIGIN = "https://taskeo.test";

/** id chứa đủ các ký tự làm vỡ đường dẫn / query nếu quên encode. */
const TRICKY_ID = "a b/c?d#e&f";

function task(fields: Partial<Task> & Pick<Task, "id" | "title">): Task {
  return {
    spaceId: "sp-1",
    projectId: "pj-1",
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...fields,
  };
}

function space(fields: Partial<Space> & Pick<Space, "id" | "name">): Space {
  return {
    description: "",
    color: "#8B73D5",
    tint: "#F0ECFA",
    icon: "palette",
    driveFolderId: null,
    ...fields,
  };
}

function workspaceFile(fields: Partial<WorkspaceFile> & Pick<WorkspaceFile, "id" | "name">): WorkspaceFile {
  return {
    kind: "doc",
    spaceId: "sp-1",
    projectId: "pj-1",
    modifiedAt: "2026-12-01T00:00:00.000Z",
    url: null,
    ...fields,
  };
}

function driveFile(fields: Partial<DriveFileItem> & Pick<DriveFileItem, "id" | "name">): DriveFileItem {
  return {
    kind: "doc",
    url: null,
    modifiedAt: "2026-12-01T00:00:00.000Z",
    spaceId: "sp-1",
    projectId: "pj-1",
    spaceName: "Viewix Factory",
    projectName: "Website redesign",
    shortcut: false,
    ...fields,
  };
}

const DRIVE_URL = "https://docs.google.com/document/d/1abcDEF/edit";

/** Mọi URL không được phép hiện như liên kết. */
const BLOCKED_URLS = [
  ["không phải https", "http://evil.example"],
  ["host không phải Drive", "https://not-drive.com"],
  ["host giống Drive nhưng khác tên miền", "https://docs.google.com.evil.example/document/d/1/edit"],
  ["javascript:", "javascript:alert(1)"],
  ["chuỗi không phải URL", "chỉ là chữ"],
  ["chuỗi rỗng", ""],
] as const;

describe("taskSearchEntry", () => {
  it("dựng kết quả nhóm Công việc với đích /tasks?task=<id>", () => {
    const entry = taskSearchEntry(task({ id: "t-1", title: "Hoàn thiện landing page", description: "Bản desktop" }));
    expect(entry).toEqual({
      group: "task",
      id: "t-1",
      title: "Hoàn thiện landing page",
      subtitle: "Bản desktop",
      target: { kind: "route", href: "/tasks?task=t-1" },
    });
  });

  it("mô tả rỗng hoặc chỉ khoảng trắng → không có khoá subtitle", () => {
    expect(taskSearchEntry(task({ id: "t-1", title: "Việc", description: "" }))).not.toHaveProperty("subtitle");
    expect(taskSearchEntry(task({ id: "t-2", title: "Việc", description: "   " }))).not.toHaveProperty("subtitle");
  });

  it("TASK_QUERY_PARAM đúng là tên tham số trong href (P11 nhập lại hằng này)", () => {
    expect(TASK_QUERY_PARAM).toBe("task");
    const entry = taskSearchEntry(task({ id: "t-9", title: "Việc" }));
    const target = entry.target;
    expect(target.kind).toBe("route");
    const url = new URL(target.kind === "route" ? target.href : "", ORIGIN);
    expect(url.searchParams.get(TASK_QUERY_PARAM)).toBe("t-9");
  });

  it("id có khoảng trắng / / / ? / # được encode nên href không vỡ", () => {
    const entry = taskSearchEntry(task({ id: TRICKY_ID, title: "Việc" }));
    const href = entry.target.kind === "route" ? entry.target.href : "";
    expect(href).toBe(`/tasks?task=${encodeURIComponent(TRICKY_ID)}`);
    const url = new URL(href, ORIGIN);
    expect(url.pathname).toBe("/tasks");
    expect(url.hash).toBe("");
    expect([...url.searchParams.keys()]).toEqual([TASK_QUERY_PARAM]);
    expect(url.searchParams.get(TASK_QUERY_PARAM)).toBe(TRICKY_ID);
  });

  it("giữ nguyên id gốc trong `id` (href encode, dữ liệu thì không)", () => {
    expect(taskSearchEntry(task({ id: TRICKY_ID, title: "Việc" })).id).toBe(TRICKY_ID);
  });
});

describe("projectSearchEntry", () => {
  it("dựng kết quả nhóm Dự án với đích /projects/<id>", () => {
    const entry = projectSearchEntry({ id: "pj-web", name: "Website redesign", description: "Trải nghiệm mới" });
    expect(entry).toEqual({
      group: "project",
      id: "pj-web",
      title: "Website redesign",
      subtitle: "Trải nghiệm mới",
      target: { kind: "route", href: "/projects/pj-web" },
    });
  });

  it("id lạ được encode, đường dẫn vẫn đúng một đoạn con", () => {
    const entry = projectSearchEntry({ id: TRICKY_ID, name: "Dự án" });
    const href = entry.target.kind === "route" ? entry.target.href : "";
    expect(href).toBe(`/projects/${encodeURIComponent(TRICKY_ID)}`);
    const url = new URL(href, ORIGIN);
    expect(url.pathname).toBe(`/projects/${encodeURIComponent(TRICKY_ID)}`);
    expect(url.search).toBe("");
    expect(url.hash).toBe("");
    expect(decodeURIComponent(url.pathname.slice("/projects/".length))).toBe(TRICKY_ID);
  });

  it("mô tả thiếu (dữ liệu API không có trường) → không có subtitle", () => {
    expect(projectSearchEntry({ id: "pj-web", name: "Website redesign" })).not.toHaveProperty("subtitle");
  });
});

describe("spaceSearchEntry", () => {
  it("dựng kết quả nhóm Không gian với đích /spaces/<id>", () => {
    const entry = spaceSearchEntry(space({ id: "sp-viewix", name: "Viewix Factory", description: "Trải nghiệm khác biệt" }));
    expect(entry).toEqual({
      group: "space",
      id: "sp-viewix",
      title: "Viewix Factory",
      subtitle: "Trải nghiệm khác biệt",
      target: { kind: "route", href: "/spaces/sp-viewix" },
    });
  });

  it("id lạ được encode", () => {
    const entry = spaceSearchEntry(space({ id: TRICKY_ID, name: "Không gian" }));
    const href = entry.target.kind === "route" ? entry.target.href : "";
    expect(href).toBe(`/spaces/${encodeURIComponent(TRICKY_ID)}`);
    expect(new URL(href, ORIGIN).search).toBe("");
  });
});

describe("fileSearchTarget", () => {
  it("liên kết Google Docs / Drive https → mở ở tab mới", () => {
    expect(fileSearchTarget(DRIVE_URL)).toEqual({ kind: "external", url: DRIVE_URL });
    expect(fileSearchTarget("https://drive.google.com/file/d/1abcDEF/view")).toEqual({
      kind: "external",
      url: "https://drive.google.com/file/d/1abcDEF/view",
    });
  });

  it("url null (mọi file mẫu ở chế độ demo) → none kèm lý do đọc được", () => {
    expect(fileSearchTarget(null)).toEqual({ kind: "none", reason: FILE_NO_URL_REASON });
    expect(FILE_NO_URL_REASON.trim().length).toBeGreaterThan(10);
  });

  it.each(BLOCKED_URLS)("%s → none, không bao giờ hiện như liên kết (%s)", (_name, url) => {
    const target = fileSearchTarget(url);
    expect(target.kind).toBe("none");
    expect(target).not.toHaveProperty("url");
  });

  it("url không phải Drive có lý do riêng, khác lý do thiếu url", () => {
    expect(fileSearchTarget("https://not-drive.com")).toEqual({ kind: "none", reason: FILE_NOT_DRIVE_URL_REASON });
    expect(FILE_NOT_DRIVE_URL_REASON).not.toBe(FILE_NO_URL_REASON);
    expect(FILE_NOT_DRIVE_URL_REASON.trim().length).toBeGreaterThan(10);
  });
});

describe("driveFileSearchEntry", () => {
  it("tên file làm tiêu đề, phụ đề là dự án · không gian", () => {
    const entry = driveFileSearchEntry(driveFile({ id: "f-1", name: "Kế hoạch Q3", url: DRIVE_URL }));
    expect(entry).toEqual({
      group: "doc",
      id: "f-1",
      title: "Kế hoạch Q3",
      subtitle: "Website redesign · Viewix Factory",
      target: { kind: "external", url: DRIVE_URL },
    });
  });

  it("projectName null → phụ đề chỉ còn tên không gian", () => {
    const entry = driveFileSearchEntry(driveFile({ id: "f-2", name: "Ghi chú", projectId: null, projectName: null }));
    expect(entry.subtitle).toBe("Viewix Factory");
  });

  it("thiếu cả hai tên → không có subtitle", () => {
    const entry = driveFileSearchEntry(driveFile({ id: "f-3", name: "Ghi chú", projectName: null, spaceName: "   " }));
    expect(entry).not.toHaveProperty("subtitle");
  });

  it("url null → none, không ném", () => {
    expect(driveFileSearchEntry(driveFile({ id: "f-4", name: "Ghi chú" })).target).toEqual({
      kind: "none",
      reason: FILE_NO_URL_REASON,
    });
  });
});

describe("workspaceFileSearchEntry", () => {
  const spaces = [space({ id: "sp-1", name: "Viewix Factory" })];
  const projects = [{ id: "pj-1", name: "Website redesign", description: "" }];

  it("tra tên không gian / dự án của store demo làm phụ đề", () => {
    const entry = workspaceFileSearchEntry(workspaceFile({ id: "f-1", name: "Kế hoạch Q3" }), { spaces, projects });
    expect(entry).toEqual({
      group: "doc",
      id: "f-1",
      title: "Kế hoạch Q3",
      subtitle: "Website redesign · Viewix Factory",
      target: { kind: "none", reason: FILE_NO_URL_REASON },
    });
  });

  it("file nằm thẳng trong không gian (projectId null) → chỉ tên không gian", () => {
    const entry = workspaceFileSearchEntry(workspaceFile({ id: "f-2", name: "Ghi chú", projectId: null }), { spaces, projects });
    expect(entry.subtitle).toBe("Viewix Factory");
  });

  it("dự án đã bị xoá → không ném, phụ đề còn tên không gian", () => {
    const file = workspaceFile({ id: "f-3", name: "Ghi chú", projectId: "pj-đã-xoá" });
    expect(() => workspaceFileSearchEntry(file, { spaces, projects })).not.toThrow();
    expect(workspaceFileSearchEntry(file, { spaces, projects }).subtitle).toBe("Viewix Factory");
  });

  it("không gian và dự án đều đã bị xoá → không ném, không có subtitle", () => {
    const file = workspaceFile({ id: "f-4", name: "Ghi chú", spaceId: "sp-đã-xoá", projectId: "pj-đã-xoá" });
    expect(() => workspaceFileSearchEntry(file, { spaces: [], projects: [] })).not.toThrow();
    expect(workspaceFileSearchEntry(file, { spaces: [], projects: [] })).not.toHaveProperty("subtitle");
  });

  it("url Drive hợp lệ (file gắn qua Picker) → external", () => {
    const file = workspaceFile({ id: "f-5", name: "Ghi chú", url: DRIVE_URL });
    expect(workspaceFileSearchEntry(file, { spaces, projects }).target).toEqual({ kind: "external", url: DRIVE_URL });
  });

  it.each(BLOCKED_URLS)("url %s → none", (_name, url) => {
    const file = workspaceFile({ id: "f-6", name: "Ghi chú", url });
    expect(workspaceFileSearchEntry(file, { spaces, projects }).target.kind).toBe("none");
  });
});

describe("searchEntriesFromWorkspace", () => {
  const source = {
    tasks: [task({ id: "t-1", title: "Hoàn thiện landing page" })],
    projects: [{ id: "pj-1", name: "Website redesign", description: "" }],
    spaces: [space({ id: "sp-1", name: "Viewix Factory" })],
    files: [workspaceFile({ id: "f-1", name: "Kế hoạch Q3" })],
  };

  it("trả đúng group cho từng loại dữ liệu", () => {
    const entries = searchEntriesFromWorkspace(source);
    expect(entries).toHaveLength(4);
    expect(entries.map((entry) => [entry.group, entry.id])).toEqual([
      ["task", "t-1"],
      ["project", "pj-1"],
      ["space", "sp-1"],
      ["doc", "f-1"],
    ]);
  });

  it("file demo lấy phụ đề từ không gian / dự án trong cùng state", () => {
    const doc = searchEntriesFromWorkspace(source).find((entry) => entry.group === "doc");
    expect(doc?.subtitle).toBe("Website redesign · Viewix Factory");
  });

  it("state rỗng → [] và không ném", () => {
    expect(searchEntriesFromWorkspace({ tasks: [], projects: [], spaces: [], files: [] })).toEqual([]);
  });

  it("không sửa dữ liệu đầu vào", () => {
    const snapshot = JSON.stringify(source);
    searchEntriesFromWorkspace(source);
    expect(JSON.stringify(source)).toBe(snapshot);
  });

  it("nhận thẳng `WorkspaceState` của store demo (khẳng định lúc biên dịch)", () => {
    const state: WorkspaceState = {
      version: 1,
      spaces: [space({ id: "sp-1", name: "Viewix Factory" })],
      projects: [{ id: "pj-1", spaceId: "sp-1", name: "Website redesign", description: "", status: "ACTIVE", dueDate: null }],
      tasks: [task({ id: "t-1", title: "Việc" })],
      files: [workspaceFile({ id: "f-1", name: "Ghi chú" })],
      activities: [],
    };
    expect(searchEntriesFromWorkspace(state).map((entry) => entry.group)).toEqual(["task", "project", "space", "doc"]);
  });
});

describe("searchEntriesFromApi", () => {
  // Không gian / dự án từ API có hình dạng `NamedOption` của `modules/docs/services/create-doc-api.ts`;
  // phần thuần này không phụ thuộc module docs nên test dùng đúng object literal mà bên gọi sẽ truyền vào.
  const source = {
    tasks: [task({ id: "t-1", title: "Hoàn thiện landing page", description: "Bản desktop" })],
    projects: [{ id: "pj-1", name: "Website redesign", description: "Trải nghiệm mới" }],
    spaces: [{ id: "sp-1", name: "Viewix Factory", description: "Trải nghiệm khác biệt" }],
    files: [driveFile({ id: "f-1", name: "Kế hoạch Q3", url: DRIVE_URL })],
  };

  it("trả đúng group cho từng loại dữ liệu", () => {
    expect(searchEntriesFromApi(source).map((entry) => [entry.group, entry.id])).toEqual([
      ["task", "t-1"],
      ["project", "pj-1"],
      ["space", "sp-1"],
      ["doc", "f-1"],
    ]);
  });

  it("file API dùng sẵn spaceName / projectName của chính nó", () => {
    const doc = searchEntriesFromApi(source).find((entry) => entry.group === "doc");
    expect(doc?.subtitle).toBe("Website redesign · Viewix Factory");
    expect(doc?.target).toEqual({ kind: "external", url: DRIVE_URL });
  });

  it("mọi nguồn rỗng → [] và không ném", () => {
    expect(searchEntriesFromApi({ tasks: [], projects: [], spaces: [], files: [] })).toEqual([]);
  });
});

describe("nối với lõi tìm kiếm (P1)", () => {
  const entries = searchEntriesFromWorkspace({
    tasks: [task({ id: "t-1", title: "Hoàn thiện landing page" })],
    projects: [{ id: "pj-1", name: "Landing page mới", description: "" }],
    spaces: [space({ id: "sp-1", name: "Viewix Factory", description: "Landing page và hơn thế" })],
    files: [workspaceFile({ id: "f-1", name: "Ảnh landing page" })],
  });

  it("searchEntries trả kết quả vào đúng nhóm", () => {
    const groups = searchEntries("LANDING", entries);
    expect(groups.map((group) => [group.group, group.items.map((item) => item.id)])).toEqual([
      ["task", ["t-1"]],
      ["project", ["pj-1"]],
      ["space", ["sp-1"]],
      ["doc", ["f-1"]],
    ]);
  });

  it("chọn một công việc từ kết quả cho href mở drawer", () => {
    const hit = searchEntries("hoàn thiện", entries)[0].items[0];
    expect(hit.target).toEqual({ kind: "route", href: "/tasks?task=t-1" });
  });

  it("từ khoá không khớp gì → mọi nhóm rỗng", () => {
    expect(searchEntries("zzz", entries).every((group) => group.items.length === 0)).toBe(true);
  });
});
