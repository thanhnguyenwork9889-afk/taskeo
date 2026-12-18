import { connection } from "next/server";
import { ALREADY_ATTACHED_CODE, DRIVE_NOT_CONNECTED_CODE, INVALID_TARGET_CODE } from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK, TOO_MANY_FILES_CODE } from "@/shared/constants/task-codes";
import type { AttachTaskFileResponse, TaskFilesResponse } from "@/shared/types/types";
import { attachTaskFileInputSchema } from "@/shared/schemas/validation";
import { getApiUserId } from "@/core/auth/session";
import { withGoogleDeadline } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS } from "@/shared/constants/timeouts";
import {
  fail,
  failWithCode,
  handleUnexpected,
  isValidRouteId,
  ok,
  readJson,
  unauthorized,
  unavailable,
  validationError,
} from "@/core/http/api-response";

// Handler ghi: phần gọi Google chịu hạn tổng của route, không theo `request.signal` (huỷ giữa chừng làm Google lệch với DB).
// `@/modules/tasks/services/server/task-files` được import động: chế độ demo (503) không khởi tạo Prisma và không nạp
// code Google phía server.

interface TaskFilesRouteContext {
  params: Promise<{ id: string }>;
}

const NOT_FOUND_MESSAGE = "Không tìm thấy công việc";
const DRIVE_NOT_CONNECTED_MESSAGE = "Bạn chưa kết nối Google Drive";
const INVALID_TARGET_MESSAGE =
  "File này không mở được bằng Taskeo hoặc không phải Google Docs / Sheets / Slides";
const ALREADY_ATTACHED_MESSAGE = "File này đã được gắn vào công việc rồi";
const TOO_MANY_FILES_MESSAGE = `Mỗi công việc chỉ gắn được tối đa ${MAX_FILES_PER_TASK} file`;
const DRIVE_ERROR_MESSAGE = "Không đọc được file từ Google Drive, vui lòng thử lại sau";

function notFound(): Response {
  return fail(404, NOT_FOUND_MESSAGE);
}

/**
 * GET /api/tasks/[id]/files
 * → 200 { data: { files: TaskFileItem[] }, error: null } (mới gắn nhất trước; chỉ đọc DB, không gọi
 *   Google, không cần Drive đã kết nối)
 * | 401 | 404 công việc không có / của người khác / id sai | 503.
 */
export async function GET(_request: Request, { params }: TaskFilesRouteContext): Promise<Response> {
  // Không bọc try/catch: connection() báo cho Next dừng prerender tại đây.
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const { listTaskFiles } = await import("@/modules/tasks/server");
    const files = await listTaskFiles(viewer.userId, id);
    if (!files) return notFound();
    const data: TaskFilesResponse = { files };
    return ok(data);
  } catch (error) {
    return handleUnexpected(error, "GET /api/tasks/[id]/files");
  }
}

/**
 * POST /api/tasks/[id]/files { driveFileId }
 * → 201 { data: { file: TaskFileItem }, error: null } (lối tắt được quy về file đích; id, tên và
 *   mimeType lưu theo Drive, không theo client)
 * | 400 JSON hỏng / body sai / khoá lạ | 401
 * | 403 error.code = "drive_not_connected"
 * | 404 công việc không có / của người khác / id sai, không có code
 * | 404 error.code = "invalid_target" (file không đọc được bằng Taskeo, đã vào thùng rác, hoặc không
 *   phải Docs / Sheets / Slides)
 * | 409 error.code = "already_attached" | 409 error.code = "too_many_files" (đã có
 *   `MAX_FILES_PER_TASK` file) | 502 Google lỗi / quá hạn | 503.
 */
export async function POST(request: Request, { params }: TaskFilesRouteContext): Promise<Response> {
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return viewer.status === 401 ? unauthorized() : unavailable();

    const { id } = await params;
    if (!isValidRouteId(id)) return notFound();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const parsed = attachTaskFileInputSchema.safeParse(body.value);
    if (!parsed.success) return validationError(parsed.error);

    const { attachTaskFile } = await import("@/modules/tasks/server");
    const result = await withGoogleDeadline(GOOGLE_ROUTE_DEADLINE_MS["POST /api/tasks/[id]/files"], undefined, () =>
      attachTaskFile(viewer.userId, id, parsed.data),
    );
    if (result.ok) {
      const data: AttachTaskFileResponse = { file: result.file };
      return ok(data, 201);
    }

    switch (result.reason) {
      case "not_found":
        return notFound();
      case "drive_not_connected":
        return failWithCode(403, DRIVE_NOT_CONNECTED_MESSAGE, DRIVE_NOT_CONNECTED_CODE);
      case "invalid_target":
        return failWithCode(404, INVALID_TARGET_MESSAGE, INVALID_TARGET_CODE);
      case "already_attached":
        return failWithCode(409, ALREADY_ATTACHED_MESSAGE, ALREADY_ATTACHED_CODE);
      case "too_many_files":
        return failWithCode(409, TOO_MANY_FILES_MESSAGE, TOO_MANY_FILES_CODE);
      case "drive_error":
        return fail(502, DRIVE_ERROR_MESSAGE);
      default: {
        const unhandled: never = result.reason;
        throw new Error(`Unhandled attachTaskFile reason: ${String(unhandled)}`);
      }
    }
  } catch (error) {
    return handleUnexpected(error, "POST /api/tasks/[id]/files");
  }
}
