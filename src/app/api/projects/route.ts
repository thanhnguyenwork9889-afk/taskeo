import { connection } from "next/server";
import { getApiUserId } from "@/core/auth/session";
import { handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// `@/modules/projects/services/server/projects` được import động: chế độ demo (503) không khởi tạo Prisma.

/**
 * GET /api/projects (không nhận query; tham số lạ hay gửi lặp đều bị bỏ qua)
 * → 200 { data: Project[], error: null } — mọi dự án của người dùng, tối đa
 * `MAX_PROJECTS_PER_USER` | 401 chưa đăng nhập | 503 demo / thiếu cấu hình.
 */
export async function GET(): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();
    const { listAllProjects } = await import("@/modules/projects/server");
    return ok(await listAllProjects(viewer.userId));
  } catch (error) {
    return handleUnexpected(error, "GET /api/projects");
  }
}
