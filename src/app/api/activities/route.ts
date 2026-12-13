import { connection } from "next/server";
import { LIST_ACTIVITIES_QUERY_KEYS, listActivitiesQuerySchema, queryToObject } from "@/shared/schemas/validation";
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

// `@/modules/dashboard/services/server/activities` được import động: chế độ demo (503) không khởi tạo Prisma.

/**
 * GET /api/activities?limit=&from=
 * → 200 { data: Activity[], error: null } (mới nhất trước, chỉ `type` đã biết; `limit` 1–200, mặc định 50)
 * | 400 limit / from sai hoặc key lặp | 401 | 503.
 *
 * `from` (tuỳ chọn): mốc ISO 8601 **có** múi giờ (`Z` hoặc `±hh:mm`; `+` phải encode `%2B`), chỉ trả
 * bản ghi `createdAt >= from`. Rỗng (`?from=`) coi như không gửi.
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const query = queryToObject(new URL(request.url).searchParams, LIST_ACTIVITIES_QUERY_KEYS);
    if (!query.ok) return fail(400, duplicateQueryKeyMessage(query.key));

    const parsed = listActivitiesQuerySchema.safeParse(query.value);
    if (!parsed.success) return validationError(parsed.error);

    const { listActivities } = await import("@/modules/dashboard/server");
    return ok(await listActivities(viewer.userId, { limit: parsed.data.limit, from: parsed.data.from }));
  } catch (error) {
    return handleUnexpected(error, "GET /api/activities");
  }
}
