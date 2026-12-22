import { connection } from "next/server";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/gmail";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, failWithCode, handleUnexpected, ok, unauthorized, unavailable } from "@/core/http/api-response";

// `@/modules/gmail/server` được import động: chế độ demo (503) và người chưa đăng nhập (401) không khởi tạo
// Prisma và không nạp code Google phía server. Không đặt `Cache-Control`: mỗi lần tải thẻ là một `labels.get` thật.

const GMAIL_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Gmail";
const GMAIL_ERROR_MESSAGE = "Không lấy được số thư chưa đọc từ Gmail, vui lòng thử lại sau";

/**
 * GET /api/gmail/unread
 * → 200 { data: { unread: number }, error: null } (số thư chưa đọc của INBOX; không có tiêu đề / nội dung)
 * | 401 | 403 error.code = "gmail_not_connected" | 502 Google lỗi / quá hạn | 503.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { getUnreadMailCount } = await import("@/modules/gmail/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/gmail/unread"], request.signal, () =>
      getUnreadMailCount(viewer.userId),
    );

    switch (result.status) {
      case "ok":
        return ok({ unread: result.unread });
      case "not_connected":
        return failWithCode(403, GMAIL_NOT_CONNECTED_MESSAGE, GMAIL_NOT_CONNECTED_CODE);
      case "error":
        return fail(502, GMAIL_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/gmail/unread");
  }
}
