import { DRIVE_FILE_ID_PATTERN } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { fail, handleUnexpected, isValidRouteId, unauthorized, unavailable } from "@/core/http/api-response";

// `@/modules/tasks/services/server/task-files` được import động: chế độ demo (503) không khởi tạo Prisma.

interface TaskFileRouteContext {
  params: Promise<{ id: string; driveFileId: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy file trong công việc này";

function notFound(): Response {
  return fail(404, NOT_FOUND_MESSAGE);
}

/**
 * DELETE /api/tasks/[id]/files/[driveFileId]
 * → 204 (body rỗng; chỉ xoá dòng TaskFile, không đụng Drive)
 * | 401 | 404 công việc không có / của người khác / file chưa gắn / id sai (không phân biệt) | 503.
 */
export async function DELETE(_request: Request, { params }: TaskFileRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id, driveFileId } = await params;
    if (!isValidRouteId(id) || !DRIVE_FILE_ID_PATTERN.test(driveFileId)) return notFound();

    const { detachTaskFile } = await import("@/modules/tasks/server");
    const detached = await detachTaskFile(viewer.userId, id, driveFileId);
    return detached ? new Response(null, { status: 204 }) : notFound();
  } catch (error) {
    return handleUnexpected(error, "DELETE /api/tasks/[id]/files/[driveFileId]");
  }
}
