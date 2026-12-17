import { connection } from "next/server";
import { updateSpaceInputSchema } from "@/shared/schemas/validation";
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
// `@/modules/spaces/services/server/spaces` và `@/modules/spaces/services/server/space-calendar` được import động: chế độ demo (503) không khởi tạo Prisma.

interface SpaceRouteContext {
  params: Promise<{ id: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy không gian";

function notFound(): Response {
  return fail(404, NOT_FOUND_MESSAGE);
}

/** GET /api/spaces/[id] → 200 { data: Space, error: null } | 404 */
export async function GET(_request: Request, { params }: SpaceRouteContext): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { getSpace } = await import("@/modules/spaces/server");
    const space = await getSpace(viewer.userId, id);
    return space ? ok(space) : notFound();
  } catch (error) {
    return handleUnexpected(error, "GET /api/spaces/[id]");
  }
}

/**
 * PATCH /api/spaces/[id] { name?, description?, color?, icon? } (ít nhất một trường) → 200 { data: Space, error: null } | 404.
 * Đổi tên mà không gian có thư mục Drive → thư mục được đổi tên theo, best-effort (lỗi Google không đổi kết quả).
 */
export async function PATCH(request: Request, { params }: SpaceRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const parsed = updateSpaceInputSchema.safeParse(body.value);
    if (!parsed.success) return validationError(parsed.error);

    const { updateSpace } = await import("@/modules/spaces/server");
    const space = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["PATCH /api/spaces/[id]"], undefined, () =>
      updateSpace(viewer.userId, id, parsed.data),
    );
    return space ? ok(space) : notFound();
  } catch (error) {
    return handleUnexpected(error, "PATCH /api/spaces/[id]");
  }
}

/**
 * DELETE /api/spaces/[id] → 204 (body rỗng) | 404. Công việc của không gian bị xoá theo cascade; sự kiện
 * hạn chót của chúng trên Google Calendar được xoá best-effort sau đó (lỗi Google không đổi kết quả).
 * Thư mục Drive của không gian (nếu có) được giữ lại, đổi tên "… (đã xoá khỏi Taskeo)" best-effort; thư mục
 * con của các dự án vẫn nằm bên trong.
 */
export async function DELETE(_request: Request, { params }: SpaceRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { deleteSpaceWithCalendarEvents } = await import("@/modules/spaces/server");
    const deleted = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["DELETE /api/spaces/[id]"], undefined, () =>
      deleteSpaceWithCalendarEvents(viewer.userId, id),
    );
    return deleted ? new Response(null, { status: 204 }) : notFound();
  } catch (error) {
    return handleUnexpected(error, "DELETE /api/spaces/[id]");
  }
}
