import { connection } from "next/server";
import { updateProjectInputSchema } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  fail,
  handleUnexpected,
  isValidRouteId,
  ok,
  readJson,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm Google lệch với DB).
// `@/modules/projects/services/server/projects` được import động: chế độ demo (503) không khởi tạo Prisma.

interface ProjectRouteContext {
  params: Promise<{ id: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy dự án";
const CONFLICT_MESSAGE = "Tên dự án đã tồn tại trong không gian này";

function notFound(): Response {
  return fail(404, NOT_FOUND_MESSAGE);
}

/** GET /api/projects/[id] → 200 { data: Project, error: null } | 404 */
export async function GET(_request: Request, { params }: ProjectRouteContext): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { getProject } = await import("@/modules/projects/server");
    const project = await getProject(viewer.userId, id);
    return project ? ok(project) : notFound();
  } catch (error) {
    return handleUnexpected(error, "GET /api/projects/[id]");
  }
}

/**
 * PATCH /api/projects/[id] { name?, description?, status?, dueDate? } (ít nhất một trường)
 * → 200 { data: Project, error: null } | 404 | 409 trùng tên trong không gian
 *
 * Tác dụng phụ (`configured`, best-effort): đổi tên mà dự án có thư mục Drive → đổi tên thư mục theo
 * (chờ tối đa ~10 s). Drive lỗi / chưa kết nối không đổi mã trạng thái hay hình dạng phản hồi.
 */
export async function PATCH(request: Request, { params }: ProjectRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const parsed = updateProjectInputSchema.safeParse(body.value);
    if (!parsed.success) return validationError(parsed.error);

    const { updateProject } = await import("@/modules/projects/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["PATCH /api/projects/[id]"], undefined, () =>
      updateProject(viewer.userId, id, parsed.data),
    );
    if (result.ok) return ok(result.project);
    return result.reason === "conflict" ? fail(409, CONFLICT_MESSAGE) : notFound();
  } catch (error) {
    return handleUnexpected(error, "PATCH /api/projects/[id]");
  }
}

/**
 * DELETE /api/projects/[id] → 204 (body rỗng) | 404. Công việc của dự án giữ lại với `projectId = null`.
 *
 * Tác dụng phụ (`configured`, best-effort): thư mục Drive của dự án được giữ lại, đổi tên thành
 * "… (đã xoá khỏi Taskeo)". Drive lỗi không đổi mã trạng thái.
 *
 * Không bọc `withGoogleDeadline`: việc dọn Drive chạy sau response (`keepAliveAfterResponse` trong
 * `deleteProject`), ngoài hạn tổng của request; mỗi bước Drive vẫn có hạn riêng.
 */
export async function DELETE(_request: Request, { params }: ProjectRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { deleteProject } = await import("@/modules/projects/server");
    const deleted = await deleteProject(viewer.userId, id);
    return deleted ? new Response(null, { status: 204 }) : notFound();
  } catch (error) {
    return handleUnexpected(error, "DELETE /api/projects/[id]");
  }
}
