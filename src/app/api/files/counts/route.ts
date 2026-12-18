import { connection } from "next/server";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  fail,
  failWithCode,
  handleUnexpected,
  ok,
  tooManyRequests,
  unauthorized,
  unavailable,
} from "@/core/http/api-response";
import { createSlidingWindowLimiter } from "@/core/http/rate-limit";
import { COUNTS_RATE_LIMIT, COUNTS_RATE_WINDOW_MS, RATE_LIMIT_MAX_KEYS } from "@/shared/constants/limits";

// Limiter mức module, theo userId, trong bộ nhớ của từng instance. Mỗi lần gọi tốn tới 2 truy vấn
// Prisma và 20 `files.list`.
const limiter = createSlidingWindowLimiter({
  limit: COUNTS_RATE_LIMIT,
  windowMs: COUNTS_RATE_WINDOW_MS,
  maxKeys: RATE_LIMIT_MAX_KEYS,
});

// `@/modules/docs/server` được import động: chế độ demo (503) không khởi tạo Prisma và không nạp
// code Google phía server.

const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const DRIVE_ERROR_MESSAGE = "Không tải được tài liệu từ Google Drive, vui lòng thử lại sau";

/**
 * GET /api/files/counts (không nhận query)
 * → 200 { data: { spaces: Record<spaceId, { count, capped }>, projects: Record<projectId, { count, capped }> }, error: null }
 *   (số của không gian gồm cả file của dự án; `capped` = còn trang chưa đọc, số thật ≥ `count`;
 *   không gian không đếm được vắng mặt trong `spaces`, dự án của nó vắng trong `projects`)
 *   (khối `files.list` lỗi riêng lẻ: không gian / dự án chứa thư mục của khối đó vắng mặt)
 * | 401 | 403 error.code = "drive_not_connected"
 * | 429 error.code = "rate_limited" + Retry-After: quá 30 lần / 60 giây mỗi người dùng (đếm sau
 *   xác thực, trước khi truy vấn); không đặt Cache-Control như GET /api/files
 * | 502 mọi khối Google lỗi / quá hạn | 503.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const limit = limiter.hit(viewer.userId);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

    const { countDriveFiles } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/files/counts"], request.signal, () =>
      countDriveFiles(viewer.userId),
    );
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
