import { connection } from "next/server";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { DriveStorageResponse } from "@/shared/types/types";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// `@/modules/docs/services/server/drive-storage` được import động: chế độ demo (503) không khởi tạo Prisma và
// không nạp code Google phía server.

const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const DRIVE_ERROR_MESSAGE = "Không lấy được dung lượng Google Drive, vui lòng thử lại sau";

/**
 * GET /api/drive/storage (không nhận query)
 * → 200 { data: { storage: DriveStorage }, error: null } (số byte; `limit = null` khi không giới hạn)
 * | 401 | 403 error.code = "drive_not_connected"
 * | 502 Google lỗi / quá hạn | 503.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { getDriveStorageQuota } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/drive/storage"], request.signal, () =>
      getDriveStorageQuota(viewer.userId),
    );

    switch (result.status) {
      case "ok":
        return ok<DriveStorageResponse>({ storage: result.storage });
      case "not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "error":
        return fail(502, DRIVE_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/drive/storage");
  }
}
