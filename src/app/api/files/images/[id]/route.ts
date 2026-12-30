import { connection } from "next/server";
import { DRIVE_NOT_CONNECTED_CODE, DRIVE_NOT_CONNECTED_MESSAGE } from "@/shared/utils/google/drive-files";
import { driveFileIdSchema } from "@/shared/schemas";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { fail, failWithCode, handleUnexpected, tooManyRequests, unauthorized, unavailable } from "@/core/http/api-response";
import { createSlidingWindowLimiter } from "@/core/http/rate-limit";
import { IMAGE_READ_RATE_LIMIT, IMAGE_READ_RATE_WINDOW_MS, RATE_LIMIT_MAX_KEYS } from "@/shared/constants/limits";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";

const limiter = createSlidingWindowLimiter({
  limit: IMAGE_READ_RATE_LIMIT,
  windowMs: IMAGE_READ_RATE_WINDOW_MS,
  maxKeys: RATE_LIMIT_MAX_KEYS,
});

interface ImageRouteContext {
  params: Promise<{ id: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy hình";
const DRIVE_ERROR_MESSAGE = "Không tải được hình từ Google Drive, vui lòng thử lại sau";

/**
 * Lưu một ngày: xoá ảnh trên Drive hay ngắt kết nối thì ảnh đã xem còn hiện tối đa bấy lâu. `Vary: Cookie`: đổi tài
 * khoản trên cùng trình duyệt thì không dùng lại ảnh đã lưu của tài khoản trước.
 */
const IMAGE_HEADERS = {
  "Cache-Control": "private, max-age=86400",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/**
 * GET /api/files/images/[id] → 200 nội dung ảnh | 401 | 403 drive_not_connected | 404 không đọc được bằng quyền của
 * user, đã xoá hoặc không phải ảnh do app tải lên | 429 | 502 Google lỗi / quá hạn |
 * 503.
 */
export async function GET(request: Request, { params }: ImageRouteContext): Promise<Response> {
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const id = driveFileIdSchema.safeParse((await params).id);
    if (!id.success) return fail(404, NOT_FOUND_MESSAGE);

    const limit = limiter.hit(viewer.userId);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

    const { readDescriptionImage } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/files/images/[id]"], request.signal, () =>
      readDescriptionImage(viewer.userId, id.data),
    );
    if (result.ok) {
      return new Response(result.image.bytes, { headers: { ...IMAGE_HEADERS, "Content-Type": result.image.type } });
    }
    switch (result.reason) {
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_ERROR_MESSAGE);
      default:
        return fail(404, NOT_FOUND_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/files/images/[id]");
  }
}
