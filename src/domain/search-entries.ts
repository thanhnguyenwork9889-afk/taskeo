import type { SearchEntry, SearchGroupId, SearchTarget } from "@/shared/utils/search";
import type { DriveFileItem, WorkspaceFile } from "@/shared/types/types";
import { isDriveUrl } from "@/shared/schemas/validation";

// Mapper thuần dữ liệu nghiệp vụ → `SearchEntry` cho hộp thoại tìm kiếm Ctrl+K (T023 · P2):
// chỉ đổi hình dạng và dựng đích nhảy tới. Không I/O, không đọc đồng hồ, không bao giờ ném —
// dữ liệu có thể trỏ tới không gian / dự án đã bị xoá, hoặc thiếu hẳn `url`.
//
// Hai nguồn dữ liệu, cùng một đầu ra:
//   - chế độ demo: store demo (`WorkspaceState`) qua `searchEntriesFromWorkspace`;
//   - chế độ configured: các route `/api/*` qua `searchEntriesFromApi`.
//
// Nhận biết URL Drive dùng lại `isDriveUrl` của `shared/schemas/validation.ts` (đã có sẵn, cũng là hàm
// `fileSchema` và `FileRow` dùng) — không viết bản thứ hai để luật "chỉ https tới
// drive.google.com / docs.google.com" chỉ nằm ở đúng một chỗ.

/** Tên tham số URL mang id công việc cần mở drawer: `/tasks?task=<id>`. */
export const TASK_QUERY_PARAM = "task";

/**
 * Lý do không mở được một tài liệu. Hộp thoại `notify` nguyên văn các câu này, nên chúng phải đọc
 * được cho người dùng: ở chế độ demo **mọi** file mẫu đều `url: null` (`modules/workspace/services/seed.ts`), Enter
 * "chết" không nói gì là lỗi.
 */
export const FILE_NO_URL_REASON = "Tài liệu này chưa có liên kết Google Drive nên chưa mở được.";
export const FILE_NOT_DRIVE_URL_REASON = "Liên kết của tài liệu này không phải liên kết Google Drive hợp lệ.";

/** Dấu phân cách phụ đề, giống `driveFileSubtitle` của trang Tài liệu. */
const SUBTITLE_SEPARATOR = " · ";

/**
 * Một bản ghi có `name` + mô tả: không gian hoặc dự án.
 *
 * Kiểu khai **tại đây** chứ không nhập `NamedOption` của `modules/docs/services/create-doc-api.ts`:
 * `domain/` là lớp dưới, không được import `components/` (ESLint chặn). Khai theo cấu trúc nên
 * `NamedOption` (`{ id, name, description }`), `Space` và `Project` đều khớp vào một cách tự
 * nhiên, và `components/layout` chỉ việc truyền thẳng dữ liệu API vào.
 */
export interface SearchNamedRecord {
  id: string;
  name: string;
  /** Tuỳ chọn: dữ liệu API có thể không mang mô tả. */
  description?: string | null;
}

/** Một công việc, chỉ phần hộp thoại cần (`Task` khớp vào). */
export interface SearchTaskRecord {
  id: string;
  title: string;
  description?: string | null;
}

/** Bảng tra tên cho file của store demo (`WorkspaceFile` chỉ giữ `spaceId` / `projectId`). */
export interface SearchFileNames {
  spaces: readonly SearchNamedRecord[];
  projects: readonly SearchNamedRecord[];
}

interface SearchSourceBase {
  tasks: readonly SearchTaskRecord[];
  projects: readonly SearchNamedRecord[];
  spaces: readonly SearchNamedRecord[];
}

/** Nguồn dữ liệu chế độ demo (`WorkspaceState` khớp vào). */
export interface WorkspaceSearchSource extends SearchSourceBase {
  files: readonly WorkspaceFile[];
}

/** Nguồn dữ liệu chế độ configured: dữ liệu đã kiểm hình dạng của `/api/*`. */
export interface ApiSearchSource extends SearchSourceBase {
  files: readonly DriveFileItem[];
}

/** Trường văn bản có thể vắng / sai kiểu → chuỗi đã cắt khoảng trắng hai đầu. */
function text(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Ghép các phần phụ đề, bỏ phần trống; tất cả trống → `""`. */
function joinSubtitle(parts: readonly (string | null | undefined)[]): string {
  return parts
    .map(text)
    .filter((part) => part !== "")
    .join(SUBTITLE_SEPARATOR);
}

/**
 * Dựng một kết quả. `subtitle` rỗng → **không có khoá** `subtitle` (chứ không phải `subtitle: ""`)
 * để giao diện chỉ cần kiểm tra sự tồn tại của trường.
 */
function entryOf(fields: {
  group: SearchGroupId;
  id: string;
  title: string;
  subtitle: string;
  target: SearchTarget;
}): SearchEntry {
  const { group, id, title, subtitle, target } = fields;
  return { group, id, title, ...(subtitle === "" ? {} : { subtitle }), target };
}

/** Đường dẫn nội bộ `<base>/<id>`; `id` luôn qua `encodeURIComponent` để không vỡ đường dẫn. */
function routeTarget(base: string, id: string): SearchTarget {
  return { kind: "route", href: `${base}/${encodeURIComponent(id)}` };
}

/**
 * Đích của một tài liệu. **Chỉ** URL Drive https hợp lệ mới mở được; `null`, chuỗi rỗng, không
 * phải https hay host ngoài Google Drive / Docs đều là `none` — hộp thoại không bao giờ hiện
 * chúng như liên kết (cùng luật `FileRow` đang áp dụng ở trang Tài liệu).
 */
export function fileSearchTarget(url: string | null | undefined): SearchTarget {
  if (typeof url !== "string" || url.trim() === "") return { kind: "none", reason: FILE_NO_URL_REASON };
  if (!isDriveUrl(url)) return { kind: "none", reason: FILE_NOT_DRIVE_URL_REASON };
  return { kind: "external", url };
}

/** Công việc → kết quả nhóm Công việc; chọn nó mở `/tasks?task=<id>` (drawer chi tiết). */
export function taskSearchEntry(task: SearchTaskRecord): SearchEntry {
  return entryOf({
    group: "task",
    id: task.id,
    title: task.title,
    subtitle: text(task.description),
    target: { kind: "route", href: `/tasks?${TASK_QUERY_PARAM}=${encodeURIComponent(task.id)}` },
  });
}

/** Dự án → kết quả nhóm Dự án; chọn nó mở `/projects/<id>`. */
export function projectSearchEntry(project: SearchNamedRecord): SearchEntry {
  return entryOf({
    group: "project",
    id: project.id,
    title: project.name,
    subtitle: text(project.description),
    target: routeTarget("/projects", project.id),
  });
}

/** Không gian → kết quả nhóm Không gian; chọn nó mở `/spaces/<id>`. */
export function spaceSearchEntry(space: SearchNamedRecord): SearchEntry {
  return entryOf({
    group: "space",
    id: space.id,
    title: space.name,
    subtitle: text(space.description),
    target: routeTarget("/spaces", space.id),
  });
}

/** File Drive thật (API) → kết quả nhóm Tài liệu; phụ đề "dự án · không gian" lấy sẵn trên file. */
export function driveFileSearchEntry(file: DriveFileItem): SearchEntry {
  return entryOf({
    group: "doc",
    id: file.id,
    title: file.name,
    subtitle: joinSubtitle([file.projectName, file.spaceName]),
    target: fileSearchTarget(file.url),
  });
}

/** Tên của bản ghi theo id; id `null` hoặc đã bị xoá → `""` (không ném). */
function nameById(records: readonly SearchNamedRecord[], id: string | null): string {
  if (id === null) return "";
  return text(records.find((record) => record.id === id)?.name);
}

/**
 * File của store demo → kết quả nhóm Tài liệu. Tra tên không gian / dự án theo id; không gian
 * hoặc dự án đã bị xoá thì phần đó biến mất khỏi phụ đề thay vì làm hàm ném.
 */
export function workspaceFileSearchEntry(file: WorkspaceFile, { spaces, projects }: SearchFileNames): SearchEntry {
  return entryOf({
    group: "doc",
    id: file.id,
    title: file.name,
    subtitle: joinSubtitle([nameById(projects, file.projectId), nameById(spaces, file.spaceId)]),
    target: fileSearchTarget(file.url),
  });
}

/** Store demo → mọi kết quả có thể tìm (đủ 4 nhóm). Không sửa dữ liệu đầu vào. */
export function searchEntriesFromWorkspace({ tasks, projects, spaces, files }: WorkspaceSearchSource): SearchEntry[] {
  return [
    ...tasks.map((task) => taskSearchEntry(task)),
    ...projects.map((project) => projectSearchEntry(project)),
    ...spaces.map((space) => spaceSearchEntry(space)),
    ...files.map((file) => workspaceFileSearchEntry(file, { spaces, projects })),
  ];
}

/** Dữ liệu API (chế độ configured) → mọi kết quả có thể tìm (đủ 4 nhóm). */
export function searchEntriesFromApi({ tasks, projects, spaces, files }: ApiSearchSource): SearchEntry[] {
  return [
    ...tasks.map((task) => taskSearchEntry(task)),
    ...projects.map((project) => projectSearchEntry(project)),
    ...spaces.map((space) => spaceSearchEntry(space)),
    ...files.map((file) => driveFileSearchEntry(file)),
  ];
}
