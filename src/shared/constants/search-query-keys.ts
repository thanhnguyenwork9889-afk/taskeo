// Khoá query của hộp thoại tìm kiếm Ctrl+K (T023). Khai ở shared/ vì `query-keys.ts` cần chúng để
// invalidate, mà lớp shared không import hộp thoại tìm kiếm; `search-query.ts` re-export lại.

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
