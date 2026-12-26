import type { NamedOption, DriveFileItem, Task } from "@/shared/types";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "@/shared/constants/search-query-keys";
import { shouldRetryApiQuery } from "@/core/http/api-envelope";
import {
  fetchSearchFiles,
  fetchSearchProjects,
  fetchSearchSpaces,
  fetchSearchTasks,
} from "./search-api";

// Tuỳ chọn TanStack Query cho hộp thoại tìm kiếm Ctrl+K. Tách khỏi hook để test được hai điều kiện khó thấy
// mà không cần React:
// - chế độ demo không gửi request nào;
// - chỉ tải khi hộp thoại đã mở, không nạp sẵn lúc vào app.

/** Dữ liệu đã tải cho hộp thoại đổi chậm; 60 s đủ để mở / đóng liên tục không gọi lại API. */
export const SEARCH_STALE_TIME_MS = 60_000;

// Khoá khai ở shared/constants/search-query-keys.ts (lớp shared không import hộp thoại tìm kiếm).
export {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
};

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

/** Toàn bộ công việc của người dùng (`GET /api/tasks`); khoá riêng của hộp thoại. */
export function searchTasksQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: SEARCH_TASKS_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Task[]> => fetchSearchTasks(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** Toàn bộ không gian (`GET /api/spaces`); khoá riêng của hộp thoại. */
export function searchSpacesQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: SEARCH_SPACES_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<NamedOption[]> => fetchSearchSpaces(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** Toàn bộ dự án của người dùng, mọi không gian (`GET /api/projects`). */
export function searchProjectsQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: SEARCH_PROJECTS_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<NamedOption[]> => fetchSearchProjects(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** File Drive mới sửa gần nhất (`GET /api/files?limit=100`); khoá riêng của hộp thoại. */
export function searchFilesQueryOptions({ enabled }: SearchQueryInput) {
  return {
    queryKey: SEARCH_FILES_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<DriveFileItem[]> => fetchSearchFiles(signal),
    staleTime: SEARCH_STALE_TIME_MS,
    retry: shouldRetryApiQuery,
    enabled,
  };
}

/** Bốn object options của hộp thoại, mỗi nguồn nối đúng cờ cổng của nó. */
export interface SearchQueryPlan {
  tasks: ReturnType<typeof searchTasksQueryOptions>;
  spaces: ReturnType<typeof searchSpacesQueryOptions>;
  projects: ReturnType<typeof searchProjectsQueryOptions>;
  files: ReturnType<typeof searchFilesQueryOptions>;
}

/** Cổng → bốn object options, đúng cặp cờ ↔ nguồn. */
export function searchQueryPlan(gates: SearchQueryGates): SearchQueryPlan {
  return {
    tasks: searchTasksQueryOptions({ enabled: gates.tasks }),
    spaces: searchSpacesQueryOptions({ enabled: gates.spaces }),
    projects: searchProjectsQueryOptions({ enabled: gates.projects }),
    files: searchFilesQueryOptions({ enabled: gates.files }),
  };
}
