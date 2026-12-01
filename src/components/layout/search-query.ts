import type { DriveFileItem, Task } from "@/domain/types";
import { shouldRetryApiQuery } from "./api-envelope";
import type { NamedOption } from "./create-doc-api";
import { API_PROJECTS_QUERY_KEY, API_SPACES_QUERY_KEY, API_TASKS_QUERY_KEY, driveFilesQueryKey } from "./query-keys";
import {
  SEARCH_FILE_LIMIT,
  fetchSearchFiles,
  fetchSearchProjects,
  fetchSearchSpaces,
  fetchSearchTasks,
} from "./search-api";

// Tuỳ chọn TanStack Query cho hộp thoại tìm kiếm Ctrl+K (T023). Tách khỏi hook để test được hai
// điều kiện khó thấy mà không cần React:
// - **chế độ demo không gửi request nào** (T022 bị bắt lỗi đúng chỗ này: `enabled: !isDemo` thành
//   code chết vì không test nào khẳng định nó),
// - **chỉ tải khi hộp thoại đã mở**, không nạp sẵn lúc vào app.
// Hai điều kiện nằm trong **cùng một hàm** `searchQueryGates` để không thể quên một trong hai, và
// hàm đó trả đúng một cờ cho mỗi nguồn nên `search-query.test.ts` đối chiếu được danh sách cổng
// với danh sách hàm options.
//
// Khoá query **không** chứa từ khoá người dùng gõ: lọc / xếp hạng làm hoàn toàn trong bộ nhớ
// (`domain/search.ts`). Khoá mang từ khoá thì mỗi ký tự gõ là một khoá mới, tức một request mới,
// mà `GET /api/tasks` có thể trả tới 2000 công việc. Khoá cố định còn để chia chung cache với thẻ
// Hoạt động (`api-tasks`), hộp thoại tạo tài liệu (`api-spaces`) và trang `/docs` (`drive-files`).

/** Dữ liệu đã tải cho hộp thoại đổi chậm; 60 s đủ để mở / đóng liên tục không gọi lại API. */
export const SEARCH_STALE_TIME_MS = 60_000;

export interface SearchQueryGatesInput {
  /** Chế độ demo: hộp thoại đọc store nên không được gửi request nào. */
  isDemo: boolean;
  /** Hộp thoại đã mở chưa — chưa mở thì không nguồn nào được tải. */
  open: boolean;
  /** Đã kết nối Google Drive chưa — chưa thì nhóm Tài liệu hiện lời mời, không gọi `/api/files`. */
  driveConnected: boolean;
}

/** Một cờ bật/tắt cho mỗi nguồn dữ liệu của hộp thoại tìm kiếm. */
export interface SearchQueryGates {
  tasks: boolean;
  spaces: boolean;
  projects: boolean;
  files: boolean;
}

/** Nguồn nào được phép gọi: demo hoặc chưa mở → tắt hết; chưa kết nối Drive → chỉ tắt `files`. */
export function searchQueryGates({ isDemo, open, driveConnected }: SearchQueryGatesInput): SearchQueryGates {
  const active = !isDemo && open;
  return { tasks: active, spaces: active, projects: active, files: active && driveConnected };
}

export interface SearchQueryInput {
  /** Lấy từ đúng cờ tương ứng của `searchQueryGates`, không tự tính lại. */
  enabled: boolean;
}

/** Toàn bộ công việc của người dùng (`GET /api/tasks`); chung cache với thẻ Hoạt động. */
export function searchTasksQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: API_TASKS_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Task[]> => fetchSearchTasks(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** Toàn bộ không gian (`GET /api/spaces`); chung cache với hộp thoại tạo tài liệu. */
export function searchSpacesQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: API_SPACES_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<NamedOption[]> => fetchSearchSpaces(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** Toàn bộ dự án của người dùng, mọi không gian (`GET /api/projects`). */
export function searchProjectsQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: API_PROJECTS_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<NamedOption[]> => fetchSearchProjects(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** File Drive mới sửa gần nhất (`GET /api/files?limit=100`); cùng khoá với trang `/docs`. */
export function searchFilesQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: driveFilesQueryKey({ limit: SEARCH_FILE_LIMIT }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<DriveFileItem[]> => fetchSearchFiles(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}
