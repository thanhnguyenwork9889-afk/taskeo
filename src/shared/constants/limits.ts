// Trần số bản ghi dùng chung giữa các module (vd. liệt kê file Drive phải đọc đủ không gian, dự án).

/** Số không gian tối đa của một người dùng: `createSpace` chặn ở đây, `listSpaces` cắt ở đây. */
export const MAX_SPACES = 200;
/** Số dự án tối đa trong một không gian: `createProject` chặn ở đây, `listProjects` cắt ở đây. */
export const MAX_PROJECTS_PER_SPACE = 200;

/** `GET /api/drive/picker-token`: số lần tối đa mỗi người dùng trong một cửa sổ. */
export const PICKER_TOKEN_RATE_LIMIT = 10;
export const PICKER_TOKEN_RATE_WINDOW_MS = 60_000;
/** `GET /api/files/counts`: số lần tối đa mỗi người dùng trong một cửa sổ (client đã có staleTime 60 s). */
export const COUNTS_RATE_LIMIT = 30;
export const COUNTS_RATE_WINDOW_MS = 60_000;
/** `POST /api/files/images`: số ảnh tối đa mỗi người dùng tải lên trong một cửa sổ. */
export const IMAGE_UPLOAD_RATE_LIMIT = 30;
export const IMAGE_UPLOAD_RATE_WINDOW_MS = 60_000;
/** `GET /api/files/images/[id]`: rộng hơn nhiều vì một mô tả có thể có hàng chục ảnh; mỗi lượt là hai lần gọi Drive. */
export const IMAGE_READ_RATE_LIMIT = 300;
export const IMAGE_READ_RATE_WINDOW_MS = 60_000;
/** Số khoá (người dùng) tối đa limiter giữ trong bộ nhớ. */
export const RATE_LIMIT_MAX_KEYS = 10_000;
/** `error.code` của phản hồi 429. */
export const RATE_LIMITED_CODE = "rate_limited";
