import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { UnlinkFileResponse } from "@/shared/types/types";
import { driveFileIdSchema } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm Google lệch với DB).
// `@/modules/docs/services/server/drive-files` được import động: chế độ demo (503) không khởi tạo Prisma và không nạp
// code Google phía server. Đoạn tĩnh `files/attach` (chỉ POST) được Next.js ưu tiên hơn `[id]`.

interface FileRouteContext {
  params: Promise<{ id: string }>;
}

const INVALID_ID_MESSAGE = "ID file Drive không hợp lệ";
const NOT_FOUND_MESSAGE = "Không tìm thấy file đã gắn";
const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const DRIVE_UNLINK_ERROR_MESSAGE = "Không bỏ gắn được file trên Google Drive, vui lòng thử lại sau";

/**
 * DELETE /api/files/[id] (id = id lối tắt Drive) — bỏ gắn: chuyển lối tắt vào thùng rác Drive, file
 * đích không đổi. Lối tắt phải nằm trong thư mục không gian / dự án của chính user.
 * → 200 { data: { id }, error: null }
 * | 400 id không đúng dạng id file Drive | 401
 * | 403 error.code = "drive_not_connected"
 * | 404 không phải lối tắt / đã gỡ / không thuộc thư mục của user / Drive 404 (không phân biệt)
 * | 502 Google lỗi / quá hạn | 503.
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
