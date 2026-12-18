import { connection } from "next/server";
import { readPickerConfig } from "@/core/env";
import { DRIVE_NOT_CONNECTED_CODE, PICKER_NOT_CONFIGURED_CODE } from "@/shared/utils/drive-files";
import type { PickerTokenResponse } from "@/shared/types/types";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, tooManyRequests, unauthorized, unavailable } from "@/core/http/api-response";
import { createSlidingWindowLimiter } from "@/core/http/rate-limit";
import {
  PICKER_TOKEN_RATE_LIMIT,
  PICKER_TOKEN_RATE_WINDOW_MS,
  RATE_LIMIT_MAX_KEYS,
} from "@/shared/constants/limits";

// Limiter mức module, theo userId, trong bộ nhớ của từng instance.
const limiter = createSlidingWindowLimiter({
  limit: PICKER_TOKEN_RATE_LIMIT,
  windowMs: PICKER_TOKEN_RATE_WINDOW_MS,
  maxKeys: RATE_LIMIT_MAX_KEYS,
});

// `@/modules/docs/services/server/picker-token` được import động: chế độ demo (503) và thiếu cấu hình Picker
// không khởi tạo Prisma và không nạp code Google phía server.
//
// Ngoại lệ duy nhất cho phép access token rời server (docs/02-google-cloud.md). Mọi phản hồi
// `Cache-Control: no-store`; không bao giờ log token.

const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const PICKER_NOT_CONFIGURED_MESSAGE = "Máy chủ chưa cấu hình Google Picker";
const TOKEN_ERROR_MESSAGE = "Không lấy được quyền truy cập Google Drive, vui lòng thử lại sau";

/** Gắn `Cache-Control: no-store` (token không được nằm trong cache trình duyệt / proxy). */
function noStore(response: Response): Response {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function handle(signal: AbortSignal): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const limit = limiter.hit(viewer.userId);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

    const config = readPickerConfig();
    if (config === null) {
      return failWithCode(503, PICKER_NOT_CONFIGURED_MESSAGE, PICKER_NOT_CONFIGURED_CODE);
    }

    const { getPickerAccessToken } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/drive/picker-token"], signal, () =>
      getPickerAccessToken(viewer.userId),
    );

    switch (result.status) {
      case "ok":
        return ok<PickerTokenResponse>({
          accessToken: result.accessToken,
          expiresAt: result.expiresAt,
          developerKey: config.developerKey,
          appId: config.appId,
        });
      case "not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "error":
        return fail(502, TOKEN_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/drive/picker-token");
  }
}

/**
 * GET /api/drive/picker-token (không nhận query)
 * → 200 { data: PickerTokenResponse, error: null }
 * | 401 | 403 error.code = "drive_not_connected"
 * | 429 error.code = "rate_limited" + header Retry-After (giây): quá 10 lần / 60 giây mỗi người dùng
 *   (đếm sau bước xác thực, trước khi đọc cấu hình hay gọi Google)
 * | 502 lấy / refresh token lỗi hoặc quá hạn
 * | 503 demo | 503 error.code = "picker_not_configured" (thiếu biến Picker).
 * Mọi phản hồi có `Cache-Control: no-store`.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  return noStore(await handle(request.signal));
}
