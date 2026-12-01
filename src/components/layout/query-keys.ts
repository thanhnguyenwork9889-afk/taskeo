// Key TanStack Query dùng chung giữa `components/layout` và `features/` (T017).
// `components/layout` không import `features/`, nên key nằm ở đây để hộp thoại tạo tài liệu
// invalidate được danh sách file Drive mà `features/docs` đang hiển thị.
//
// Luật đặt key: key nào **chỉ một** feature dùng thì khai ngay trong feature đó
// (vd. `API_ACTIVITIES_QUERY_KEY` ở `features/dashboard/activity-card-query.ts`); key có **từ hai**
// bên gọi cùng một route thì chuyển về đây, nếu không mỗi bên một cache rời nhau và route bị gọi
// hai lần. `API_TASKS_QUERY_KEY` đã đi đường đó: T022 khai nó trong `features/dashboard` và hẹn
// chuyển "khi có bên thứ hai", bên thứ hai là hộp thoại tìm kiếm Ctrl+K của T023 (ở ngay thư mục
// này, vì layout không được import `features/`) — cả hai cùng gọi `GET /api/tasks` không lọc.

/** Tiền tố key danh sách file Drive (`GET /api/files`); invalidate key này làm mới mọi danh sách. */
export const DRIVE_FILES_QUERY_KEY = ["drive-files"] as const;

/** Danh sách không gian từ `GET /api/spaces` (chế độ configured). */
export const API_SPACES_QUERY_KEY = ["api-spaces"] as const;

/** Toàn bộ công việc của người dùng từ `GET /api/tasks` (thẻ Hoạt động T022 + hộp thoại tìm kiếm T023). */
export const API_TASKS_QUERY_KEY = ["api-tasks"] as const;

/**
 * Toàn bộ dự án của người dùng từ `GET /api/projects` (T023).
 * Khác hẳn `apiProjectsQueryKey(spaceId)` bên dưới — đó là dự án **của một không gian**
 * (`GET /api/spaces/[id]/projects`) và nằm dưới tiền tố `api-spaces`.
 */
export const API_PROJECTS_QUERY_KEY = ["api-projects"] as const;

/** Key đầy đủ của một danh sách file Drive theo tham số lọc. */
export function driveFilesQueryKey<P>(params: P): readonly [...typeof DRIVE_FILES_QUERY_KEY, P] {
  return [...DRIVE_FILES_QUERY_KEY, params];
}

/** Danh sách dự án của một không gian từ `GET /api/spaces/[id]/projects`. */
export function apiProjectsQueryKey(spaceId: string): readonly [...typeof API_SPACES_QUERY_KEY, string, "projects"] {
  return [...API_SPACES_QUERY_KEY, spaceId, "projects"];
}
