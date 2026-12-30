import { DRIVE_NOT_CONNECTED_CODE, DRIVE_NOT_CONNECTED_MESSAGE } from "@/shared/utils/google/drive-files";
import {
  DESCRIPTION_IMAGE_MAX_BYTES,
  DESCRIPTION_IMAGE_TYPES,
  IMAGE_NAME_HEADER,
  descriptionImageSrc,
} from "@/shared/utils/google/description-images";
import { IMAGE_OWNER_QUERY_KEYS, imageOwnerSchema, queryToObject } from "@/shared/schemas";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import {
  duplicateQueryKeyMessage,
  fail,
  failWithCode,
  handleUnexpected,
  ok,
  tooManyRequests,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";
import { createSlidingWindowLimiter } from "@/core/http/rate-limit";
import { readBytes } from "@/core/http/read-bytes";
import { IMAGE_UPLOAD_RATE_LIMIT, IMAGE_UPLOAD_RATE_WINDOW_MS, RATE_LIMIT_MAX_KEYS } from "@/shared/constants/limits";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";

const limiter = createSlidingWindowLimiter({
  limit: IMAGE_UPLOAD_RATE_LIMIT,
  windowMs: IMAGE_UPLOAD_RATE_WINDOW_MS,
  maxKeys: RATE_LIMIT_MAX_KEYS,
});

const NOT_FOUND_MESSAGE = "Không tìm thấy công việc hoặc dự án";
const TYPE_MESSAGE = "Chỉ nhận hình PNG, JPEG, WebP hoặc GIF";
const SIZE_MESSAGE = "Hình lớn quá 4 MB";
const DRIVE_ERROR_MESSAGE = "Không tải được hình lên Google Drive, vui lòng thử lại sau";

function decodeName(header: string | null): string {
  try {
    return decodeURIComponent(header ?? "");
  } catch {
    return "";
  }
}

/**
 * POST /api/files/images?taskId= | ?projectId= (body = nội dung ảnh, `X-File-Name` = tên đã encode) → 201
 * { data: { src } } | 400 thiếu / thừa chủ | 401 | 403 drive_not_connected | 404 không thuộc user | 413 quá 4 MB |
 * 415 không phải ảnh được nhận (xét theo nội dung file) | 429 | 502 Google lỗi / quá hạn | 503.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const contentType = request.headers.get("content-type") ?? "";
    if (!DESCRIPTION_IMAGE_TYPES.some((type) => type === contentType)) return fail(415, TYPE_MESSAGE);

    const query = queryToObject(new URL(request.url).searchParams, IMAGE_OWNER_QUERY_KEYS);
    if (!query.ok) return fail(400, duplicateQueryKeyMessage(query.key));
    const owner = imageOwnerSchema.safeParse(query.value);
    if (!owner.success) return validationError(owner.error);

    const limit = limiter.hit(viewer.userId);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

    const bytes = await readBytes(request, DESCRIPTION_IMAGE_MAX_BYTES);
    if (!bytes) return fail(413, SIZE_MESSAGE);

    const { uploadDescriptionImage } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["POST /api/files/images"], undefined, () =>
      uploadDescriptionImage(viewer.userId, { owner: owner.data, name: decodeName(request.headers.get(IMAGE_NAME_HEADER)), bytes }),
    );
    if (result.ok) return ok({ src: descriptionImageSrc(result.id) }, 201);

    switch (result.reason) {
      case "not_found":
        return fail(404, NOT_FOUND_MESSAGE);
      case "unsupported_type":
        return fail(415, TYPE_MESSAGE);
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "POST /api/files/images");
  }
}
