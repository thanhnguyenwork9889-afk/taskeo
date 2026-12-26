import { DRIVE_NOT_CONNECTED_CODE, DRIVE_NOT_CONNECTED_MESSAGE } from "@/shared/utils/google/drive-files";
import type { UnlinkFileResponse } from "@/shared/types";
import { driveFileIdSchema } from "@/shared/schemas";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm
// Google lệch với DB).

interface FileRouteContext {
  params: Promise<{ id: string }>;
}

const INVALID_ID_MESSAGE = "ID file Drive không hợp lệ";
const NOT_FOUND_MESSAGE = "Không tìm thấy file đã gắn";
const DRIVE_UNLINK_ERROR_MESSAGE = "Không bỏ gắn được file trên Google Drive, vui lòng thử lại sau";

/**
 * DELETE /api/files/[id] (id = id lối tắt Drive) — bỏ gắn: chuyển lối tắt vào thùng rác Drive, file đích
 * không đổi.
 */
export async function DELETE(_request: Request, { params }: FileRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    const parsed = driveFileIdSchema.safeParse(id);
    if (!parsed.success) return fail(400, INVALID_ID_MESSAGE);

    const { unlinkFile } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["DELETE /api/files/[id]"], undefined, () =>
      unlinkFile(viewer.userId, parsed.data),
    );
    if (result.ok) return ok({ id: parsed.data } satisfies UnlinkFileResponse);

    switch (result.reason) {
      case "not_found":
        return fail(404, NOT_FOUND_MESSAGE);
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_UNLINK_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "DELETE /api/files/[id]");
  }
}
