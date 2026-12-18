import { connection } from "next/server";
import { createSpaceInputSchema } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import { fail, handleUnexpected, ok, readJson, unauthorized, unavailable, validationError } from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm Google lệch với DB).
// `@/modules/spaces/services/server/spaces` được import động: chế độ demo (503) không khởi tạo Prisma.

/** GET /api/spaces → 200 { data: Space[], error: null } */
export async function GET(): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();
    const { listSpaces } = await import("@/modules/spaces/server");
    return ok(await listSpaces(viewer.userId));
  } catch (error) {
    return handleUnexpected(error, "GET /api/spaces");
  }
}

/**
 * POST /api/spaces { name, description?, color?, icon? } → 201 { data: Space, error: null }
 * Đã đủ MAX_SPACES → 409.
 * Khi user đã kết nối Drive (scope drive.file), `data.driveFolderId` là id thư mục Drive vừa tạo.
 * Chưa kết nối / Drive lỗi / ghi id lỗi → vẫn 201 với `driveFolderId: null`.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const parsed = createSpaceInputSchema.safeParse(body.value);
    if (!parsed.success) return validationError(parsed.error);

    const { createSpace, MAX_SPACES } = await import("@/modules/spaces/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["POST /api/spaces"], undefined, () =>
      createSpace(viewer.userId, parsed.data),
    );
    if (!result.ok) return fail(409, `Đã đạt giới hạn ${MAX_SPACES} không gian`);
    return ok(result.space, 201);
  } catch (error) {
    return handleUnexpected(error, "POST /api/spaces");
  }
}
