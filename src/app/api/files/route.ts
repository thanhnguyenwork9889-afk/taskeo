import { connection } from "next/server";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { CreateFileResponse, DriveFileItem } from "@/shared/types/types";
import {
  createFileInputSchema,
  LIST_FILES_QUERY_KEYS,
  listFilesQuerySchema,
  queryToObject,
} from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { summarizeError } from "@/core/error-summary";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  duplicateQueryKeyMessage,
  fail,
  failWithCode,
  handleUnexpected,
  ok,
  readJson,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";

// `@/modules/docs/services/server/drive-files` được import động: chế độ demo (503) không khởi tạo Prisma và không nạp
// code Google phía server.

const SPACE_NOT_FOUND_MESSAGE = "Không tìm thấy không gian";
const PROJECT_NOT_FOUND_MESSAGE = "Không tìm thấy dự án";
const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const DRIVE_ERROR_MESSAGE = "Không tải được tài liệu từ Google Drive, vui lòng thử lại sau";
const DRIVE_CREATE_ERROR_MESSAGE =
  "Không tạo được tài liệu trên Google Drive. Tài liệu có thể đã được tạo — hãy xem Tài liệu gần đây trước khi thử lại.";

/**
 * Tên file đã gắn vào công việc đi theo tên hiện tại trên Drive (T082): lấy từ danh sách vừa đọc, chỉ file
 * thật (lối tắt mang tên của chính nó, không phải của file đích). Best-effort: lỗi chỉ ghi log, không làm
 * hỏng danh sách trả về.
 */
async function syncAttachedFileNames(userId: string, files: readonly DriveFileItem[]): Promise<void> {
  const names = files.filter((file) => !file.shortcut).map(({ id, name }) => ({ id, name }));
  if (names.length === 0) return;
  try {
    const { syncTaskFileNames } = await import("@/modules/tasks/server");
    await syncTaskFileNames(userId, names);
  } catch (error) {
    console.error("GET /api/files: không đồng bộ được tên file đã gắn", summarizeError(error));
  }
}

/**
 * GET /api/files?spaceId=&projectId=&kind=&limit=&before=
 * → 200 { data: { files: DriveFileItem[] }, error: null } (mới sửa nhất trước; `limit` 1–100, mặc định 20; `before` = mốc ISO 8601 có múi giờ, chỉ lấy file sửa trước mốc đó, dùng làm con trỏ trang, T084)
 * | 400 query sai / key lặp / spaceId + projectId cùng lúc | 401
 * | 403 error.code = "drive_not_connected" | 404 không gian / dự án không thuộc user
 * | 502 Google lỗi / quá hạn | 503.
 * Phần gọi Google có hạn tổng và bị huỷ khi client bỏ request (`request.signal`).
 */
export async function GET(request: Request): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const query = queryToObject(new URL(request.url).searchParams, LIST_FILES_QUERY_KEYS);
    if (!query.ok) return fail(400, duplicateQueryKeyMessage(query.key));

    const parsed = listFilesQuerySchema.safeParse(query.value);
    if (!parsed.success) return validationError(parsed.error);

    const { listFiles } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["GET /api/files"], request.signal, () =>
      listFiles(viewer.userId, parsed.data),
    );
    if (result.ok) {
      await syncAttachedFileNames(viewer.userId, result.files);
      return ok({ files: result.files });
    }

    switch (result.reason) {
      case "not_found":
        return fail(404, parsed.data.projectId ? PROJECT_NOT_FOUND_MESSAGE : SPACE_NOT_FOUND_MESSAGE);
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "GET /api/files");
  }
}

/**
 * POST /api/files { name, kind, spaceId, projectId? }
 * → 201 { data: { file: DriveFileItem }, error: null } (file Google trống trong thư mục Drive của
 *   dự án nếu có `projectId`, ngược lại của không gian; thư mục còn thiếu được tạo bù)
 * | 400 JSON hỏng / body sai / khoá lạ | 401
 * | 403 error.code = "drive_not_connected" | 404 không gian / dự án không thuộc user (hoặc dự án khác không gian)
 * | 502 Google lỗi / quá hạn / không tạo bù được thư mục | 503.
 * Phần gọi Google có hạn tổng; request ghi **không** bị huỷ theo `request.signal`.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const parsed = createFileInputSchema.safeParse(body.value);
    if (!parsed.success) return validationError(parsed.error);

    const { createFile } = await import("@/modules/docs/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["POST /api/files"], undefined, () =>
      createFile(viewer.userId, parsed.data),
    );
    if (result.ok) {
      const data: CreateFileResponse = { file: result.file };
      return ok(data, 201);
    }

    switch (result.reason) {
      case "not_found":
        return fail(404, parsed.data.projectId ? PROJECT_NOT_FOUND_MESSAGE : SPACE_NOT_FOUND_MESSAGE);
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "drive_error":
        return fail(502, DRIVE_CREATE_ERROR_MESSAGE);
    }
  } catch (error) {
    return handleUnexpected(error, "POST /api/files");
  }
}
