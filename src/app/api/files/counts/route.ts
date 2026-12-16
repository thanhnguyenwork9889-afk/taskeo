import { connection } from "next/server";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { getApiUserId } from "@/core/auth/session";
import {
  fail,
  failWithCode,
  handleUnexpected,
  ok,
  unauthorized,
  unavailable,
} from "@/core/http/api-response";

// `@/modules/docs/server` được import động: chế độ demo (503) không khởi tạo Prisma và không nạp
// code Google phía server.

const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const DRIVE_ERROR_MESSAGE = "Không tải được tài liệu từ Google Drive, vui lòng thử lại sau";

/**
 * GET /api/files/counts (không nhận query)
 * → 200 { data: { spaces: Record<spaceId, { count, capped }>, projects: Record<projectId, { count, capped }> }, error: null }
 *   (số của không gian gồm cả file của dự án; `capped` = còn trang chưa đọc, số thật ≥ `count`;
 *   không gian không đếm được vắng mặt trong `spaces`, dự án của nó vắng trong `projects`)
 * | 401 | 403 error.code = "drive_not_connected" | 502 Google lỗi / quá hạn | 503.
 */
export async function GET(): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { countDriveFiles } = await import("@/modules/docs/server");
    const result = await countDriveFiles(viewer.userId);
    if (result.ok) return ok(result.counts);

    switch (result.reason) {
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/files/counts");
  }
}
