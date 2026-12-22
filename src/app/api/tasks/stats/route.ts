import { connection } from "next/server";
import { TASK_STATS_QUERY_KEYS, queryToObject, taskStatsQuerySchema } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import {
  duplicateQueryKeyMessage,
  fail,
  handleUnexpected,
  ok,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";

// `@/modules/dashboard/server` được import động: chế độ demo (503) không khởi tạo Prisma.

/**
 * GET /api/tasks/stats?today=YYYY-MM-DD&from=<ISO 8601 có múi giờ>
 * → 200 { data: TaskStats, error: null }: `total`, `done`, `todo`, `inProgress`, `overdue` (chưa xong và hạn trước
 *   `today`) và `recentDoneTaskIds` (việc đang DONE hoàn thành từ `from`, tối đa 200) — thẻ "Hoạt động của tôi" dùng
 *   thay cho việc tải mọi công việc (T088)
 * | 400 thiếu / sai `today` hoặc `from`, key lặp | 401 | 503.
 * Chỉ đọc DB, không gọi Google. Dữ liệu luôn lọc theo người dùng đang đăng nhập.
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const query = queryToObject(new URL(request.url).searchParams, TASK_STATS_QUERY_KEYS);
    if (!query.ok) return fail(400, duplicateQueryKeyMessage(query.key));

    const parsed = taskStatsQuerySchema.safeParse(query.value);
    if (!parsed.success) return validationError(parsed.error);

    const { taskStats } = await import("@/modules/dashboard/server");
    return ok(await taskStats(viewer.userId, parsed.data));
  } catch (error) {
    return handleUnexpected(error, "GET /api/tasks/stats");
  }
}
