// Hằng và mã lỗi của công việc mà API route cần đọc **tĩnh**. Để ở shared/ vì import tĩnh từ
// `@/modules/tasks/server` sẽ nạp cả code Prisma, kể cả ở chế độ demo.

/** Mã lỗi 409: công việc chưa có hạn chót nên không bật lịch được. */
export const NO_DUE_DATE_CODE = "no_due_date";

/** Mã lỗi 403: người dùng chưa cấp scope `calendar.events` (gồm token đã bị thu hồi). */
export const CALENDAR_EVENTS_NOT_CONNECTED_CODE = "calendar_events_not_connected";

/** Số file tối đa gắn vào một công việc. */
export const MAX_FILES_PER_TASK = 50;

/** `error.code` của API: công việc đã có `MAX_FILES_PER_TASK` file. */
export const TOO_MANY_FILES_CODE = "too_many_files";
