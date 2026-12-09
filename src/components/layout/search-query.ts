import type { DriveFileItem, Task } from "@/domain/types";
import { shouldRetryApiQuery } from "./api-envelope";
import type { NamedOption } from "./create-doc-api";
import {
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
// mà `GET /api/tasks` có thể trả tới 2000 công việc.
//
// **Khoá riêng, không chia cache với ai.** Bản đầu của T023 dùng chung `API_TASKS_QUERY_KEY`,
// `API_SPACES_QUERY_KEY` và `driveFilesQueryKey({ limit: 100 })` với thẻ Hoạt động / hộp thoại tạo
// tài liệu / trang `/docs` để mỗi route chỉ chạy một lần; review bắt đúng lỗi: TanStack giữ **một**
// bản options cho mỗi khoá, nên hai observer khác `queryFn`, khác `retry` và khác **lớp lỗi** thì
// fetcher nào chạy là không xác định và object `error` chảy sang cả hai bên — mọi nhánh `instanceof`
// ở cả hai phía bắt chéo thành `false` (mất xử lý 401, mất nhánh 403 `drive_not_connected`).
// Giá của khoá riêng: `/api/tasks` và `/api/files` có thể được gọi hai lần khi hộp thoại và bên kia
// cùng mount — `staleTime` 60 s chặn phần lớn, và mỗi khoá chỉ còn một `queryFn` / một lớp lỗi.
// Invalidate tiền tố `drive-files` không chạm khoá `["search","files"]`, nên các chỗ ghi file dùng
// `invalidateDriveFileLists` (T037) để làm mới cả hai.

/** Dữ liệu đã tải cho hộp thoại đổi chậm; 60 s đủ để mở / đóng liên tục không gọi lại API. */
export const SEARCH_STALE_TIME_MS = 60_000;

/** Tiền tố khoá của riêng hộp thoại tìm kiếm; không khoá nào khác trong repo dùng tiền tố này. */
export const SEARCH_QUERY_KEY_PREFIX = ["search"] as const;

/** `GET /api/tasks` cho hộp thoại tìm kiếm (thẻ Hoạt động có khoá `["api-tasks"]` riêng). */
export const SEARCH_TASKS_QUERY_KEY = [...SEARCH_QUERY_KEY_PREFIX, "tasks"] as const;

/** `GET /api/spaces` cho hộp thoại tìm kiếm (hộp thoại tạo tài liệu có `["api-spaces"]` riêng). */
export const SEARCH_SPACES_QUERY_KEY = [...SEARCH_QUERY_KEY_PREFIX, "spaces"] as const;

/** `GET /api/projects` cho hộp thoại tìm kiếm (toàn bộ dự án, mọi không gian). */
export const SEARCH_PROJECTS_QUERY_KEY = [...SEARCH_QUERY_KEY_PREFIX, "projects"] as const;

/** `GET /api/files?limit=100` cho hộp thoại tìm kiếm (trang `/docs` có `["drive-files", …]` riêng). */
export const SEARCH_FILES_QUERY_KEY = [...SEARCH_QUERY_KEY_PREFIX, "files"] as const;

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

/**
 * File Drive mới sửa gần nhất (`GET /api/files?limit=100`); khoá riêng của hộp thoại.
 * Không nằm dưới tiền tố `DRIVE_FILES_QUERY_KEY`, nên các chỗ tạo / gắn / bỏ gắn tài liệu dùng
 * `invalidateDriveFileLists` (liệt kê cả khoá này qua `driveFileListKeys`) để làm mới ngay.
 */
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

/**
 * Cổng → bốn object options, đúng cặp cờ ↔ nguồn. Mảnh **thuần** cuối cùng của phần nối dây: hook
 * chỉ còn `useQuery(plan.tasks)`…, nên việc nối lẫn cờ (`enabled: gates.files` cho nguồn `tasks`)
 * bị `search-query.test.ts` bắt chứ không chờ nghiệm thu tay (phát hiện review R2).
 */
export function searchQueryPlan(gates: SearchQueryGates): SearchQueryPlan {
  return {
    tasks: searchTasksQueryOptions({ enabled: gates.tasks }),
    spaces: searchSpacesQueryOptions({ enabled: gates.spaces }),
    projects: searchProjectsQueryOptions({ enabled: gates.projects }),
    files: searchFilesQueryOptions({ enabled: gates.files }),
  };
}
