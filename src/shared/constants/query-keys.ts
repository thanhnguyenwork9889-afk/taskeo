import type { QueryKey } from "@tanstack/react-query";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "./search-query-keys";

// Key TanStack Query dùng chung giữa các module (T017).
// Lớp shared không import module, nên key nằm ở đây để hộp thoại tạo tài liệu
// invalidate được danh sách file Drive mà trang `/docs` (module docs) đang hiển thị.
//
// Luật đặt key: key nào **chỉ một** module dùng thì khai ngay trong module đó; key nằm ở đây khi
// **hai lớp khác nhau** cần đúng cùng một key, như `DRIVE_FILES_QUERY_KEY` mà hộp thoại tạo tài liệu
// invalidate và module docs hiển thị. T029 chuyển `API_TASKS_QUERY_KEY` /
// `API_ACTIVITIES_QUERY_KEY` của thẻ Hoạt động (T022) về đây vì lớp workspace ở layout phải
// **invalidate** chúng sau mỗi lần ghi; `modules/dashboard/services/activity-card-query.ts` re-export dưới
// tên cũ. Chỉ chia key để invalidate, **không** để dùng chung cache với fetcher khác (xem dưới).
//
// **T023 đã thử rồi hoàn nguyên việc gộp key để chia cache** (hộp thoại tìm kiếm Ctrl+K cũng gọi
// `GET /api/tasks`, `GET /api/spaces`, `GET /api/files?limit=100`): đừng làm lại. Chia một key chỉ
// an toàn khi **toàn bộ** options của hai bên giống nhau, không phải chỉ hình dạng dữ liệu.
// TanStack giữ **một** bản options cho mỗi key (observer cập nhật sau cùng thắng), nên hai bên khác
// `queryFn` / khác `retry` / khác **lớp lỗi** thì fetcher nào chạy là không xác định và object
// `error` chảy sang cả hai bên — mọi nhánh `instanceof` ở cả hai phía bắt chéo thành `false`
// (mất xử lý 401 và mất nhánh 403 `drive_not_connected`). Hộp thoại tìm kiếm vì vậy dùng **key
// riêng** dưới tiền tố `["search", …]` khai trong `search-query.ts`; giá phải trả là `/api/tasks`
// và `/api/files` có thể được gọi hai lần khi cả hai bên cùng mount. Khoá riêng cũng có nghĩa
// invalidate `DRIVE_FILES_QUERY_KEY` **không** chạm `["search","files"]`: chỗ ghi file nào cũng phải
// làm mới qua `driveFileListKeys()` / `invalidateDriveFileLists` (T037) để Ctrl+K thấy file mới ngay.

/** Tiền tố key danh sách file Drive (`GET /api/files`); invalidate key này làm mới mọi danh sách. */
export const DRIVE_FILES_QUERY_KEY = ["drive-files"] as const;

/** Số file Drive theo không gian / dự án (`GET /api/files/counts`); dưới tiền tố `drive-files` nên invalidate tiền tố cũng làm mới số đếm. */
export const DRIVE_FILE_COUNTS_QUERY_KEY = [...DRIVE_FILES_QUERY_KEY, "counts"] as const;

/**
 * Các khoá danh sách file Drive cần làm mới sau khi tạo / gắn / bỏ gắn tài liệu (T037). Khoá search
 * riêng của hộp thoại Ctrl+K vẫn giữ (T023 · R1) nên không nằm dưới tiền tố `drive-files`, vì vậy
 * phải liệt kê cả hai. Trả mảng mới mỗi lần, không lộ hằng khoá.
 */
export function driveFileListKeys(): QueryKey[] {
  return [[...DRIVE_FILES_QUERY_KEY], [...SEARCH_FILES_QUERY_KEY]];
}

/** Key đầy đủ của một danh sách file Drive theo tham số lọc. */
export function driveFilesQueryKey<P>(params: P): readonly [...typeof DRIVE_FILES_QUERY_KEY, P] {
  return [...DRIVE_FILES_QUERY_KEY, params];
}

/** Tiền tố key sự kiện theo cửa sổ ngày của trang Lịch (`GET /api/calendar/events`). */
export const CALENDAR_RANGE_QUERY_KEY = ["calendar-range"] as const;

/** Tiền tố key sự kiện hôm nay (`GET /api/calendar/today`). */
export const CALENDAR_TODAY_QUERY_KEY = ["calendar-today"] as const;

/** Tiền tố key nhật ký hoạt động (`GET /api/activities`) của thẻ Hoạt động (T022). */
export const API_ACTIVITIES_QUERY_KEY = ["api-activities"] as const;

/** Toàn bộ công việc từ `GET /api/tasks` của thẻ Hoạt động (T022). */
export const API_TASKS_QUERY_KEY = ["api-tasks"] as const;

/**
 * Bốn danh sách của lớp workspace ở chế độ configured (T029). Key **riêng**, không dùng lại
 * `API_TASKS_QUERY_KEY` dù cùng route: `queryFn` và lớp lỗi khác thẻ
 * Hoạt động, mà TanStack chỉ giữ một bản options cho mỗi key.
 */
export const WORKSPACE_QUERY_KEYS = {
  spaces: ["workspace", "spaces"],
  projects: ["workspace", "projects"],
  tasks: ["workspace", "tasks"],
  activities: ["workspace", "activities"],
} as const;

/**
 * Loại thao tác ghi workspace, theo phạm vi dữ liệu bị đổi:
 * - `space` / `project`: sửa (đổi tên, mô tả…);
 * - `space-create` / `project-create`: như trên, thêm số file Drive — bảng đếm đang giữ chưa có id mới nên thẻ hiện "–" (T130);
 * - `space-delete`: cascade xoá dự án + công việc, thư mục không còn trong chỉ mục file Drive;
 * - `project-delete`: công việc rơi về không gian (`SetNull`). Không gồm file Drive: server chuyển file ở nền sau response,
 *   tải ngay chỉ thấy thiếu file; provider hẹn tải lại sau (`DRIVE_MOVE_RELOAD_DELAYS_MS`, T130);
 * - `task`: tạo / sửa / đổi trạng thái / tick xong / xoá;
 * - `task-files`: gắn / bỏ gắn file Drive vào công việc (T033) — chỉ đổi `Task.linkedFileIds`, không
 *   đổi chỉ mục file Drive; từ T044 server ghi Activity `task_updated` nên làm mới cả activities.
 */
export type WorkspaceWriteKind =
  | "space"
  | "space-create"
  | "space-delete"
  | "project"
  | "project-create"
  | "project-delete"
  | "task"
  | "task-files";

const W = WORKSPACE_QUERY_KEYS;

const SPACE_KEYS: readonly QueryKey[] = [W.spaces, W.activities, SEARCH_SPACES_QUERY_KEY];
const PROJECT_KEYS: readonly QueryKey[] = [W.projects, W.activities, API_ACTIVITIES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY];

/** Danh sách key theo loại; lấy qua `workspaceKeysToInvalidate` để luôn nhận mảng mới. */
const KEYS_BY_KIND: Record<WorkspaceWriteKind, readonly QueryKey[]> = {
  space: SPACE_KEYS,
  "space-create": [...SPACE_KEYS, DRIVE_FILE_COUNTS_QUERY_KEY],
  "space-delete": [
    CALENDAR_TODAY_QUERY_KEY,
    CALENDAR_RANGE_QUERY_KEY,
    W.spaces,
    W.projects,
    W.tasks,
    W.activities,
    API_TASKS_QUERY_KEY,
    API_ACTIVITIES_QUERY_KEY,
    SEARCH_QUERY_KEY_PREFIX,
    DRIVE_FILES_QUERY_KEY,
  ],
  project: PROJECT_KEYS,
  "project-create": [...PROJECT_KEYS, DRIVE_FILE_COUNTS_QUERY_KEY],
  "project-delete": [
    W.projects,
    W.tasks,
    W.activities,
    API_TASKS_QUERY_KEY,
    API_ACTIVITIES_QUERY_KEY,
    SEARCH_QUERY_KEY_PREFIX,
  ],
  task: [
    W.tasks,
    W.activities,
    API_TASKS_QUERY_KEY,
    API_ACTIVITIES_QUERY_KEY,
    SEARCH_TASKS_QUERY_KEY,
    // Sự kiện hạn chót trên Google Calendar đổi / mất theo công việc (T030).
    CALENDAR_TODAY_QUERY_KEY,
    CALENDAR_RANGE_QUERY_KEY,
  ],
  "task-files": [W.tasks, W.activities, API_TASKS_QUERY_KEY, API_ACTIVITIES_QUERY_KEY],
};

/**
 * Key cần invalidate (theo tiền tố) sau một lần ghi workspace — thành công để thấy dữ liệu mới,
 * thất bại để khớp lại server. Gồm key workspace bị ảnh hưởng, thẻ Hoạt động (T022), hộp thoại
 * Ctrl+K (T023) và file Drive khi xoá làm đổi chỉ mục thư mục.
 * Tên không gian / dự án ở `/docs` lấy từ workspace nên đổi tên không cần làm mới file Drive.
 */
export function workspaceKeysToInvalidate(kind: WorkspaceWriteKind): QueryKey[] {
  return KEYS_BY_KIND[kind].map((key) => [...key]);
}
