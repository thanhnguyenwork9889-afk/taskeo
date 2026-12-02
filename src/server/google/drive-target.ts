import "server-only";

// Phạm vi nạp như `drive-shortcuts.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getDrive`, sau khi đã thấy scope `drive.file`.
import {
  DRIVE_RESOLVE_FIELDS,
  DRIVE_SHORTCUT_MIME,
  DRIVE_TARGET_FIELDS,
  docKindFromMime,
  toDriveFileName,
} from "@/domain/drive-files";
import type { DocKind } from "@/domain/types";
import { DRIVE_FILE_ID_PATTERN } from "@/domain/validation";

import { runWithDeadline } from "./deadline";
import {
  classifyDriveError,
  driveErrorLogFields,
  driveErrorReason,
  isDriveRateLimitReason,
  isSilentDriveError,
} from "./drive-errors";
import type { DriveFilesClient } from "./drive-folders";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "./drive-provision";

const RESOLVE_LOG_MESSAGE = "[google/drive] Không đọc được file Drive để gắn vào công việc";
const FORBIDDEN_LOG_MESSAGE = "[google/drive] Không đọc được file đích (403, kiểm tra appId Google Picker)";

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

export type TargetCheck =
  | { status: "invalid_target" }
  | { status: "ok"; name: string; kind: DocKind; mimeType: string; parents: string[] };

export type DriveTargetResult =
  | { status: "ok"; id: string; name: string; mimeType: string }
  | { status: "not_connected" }
  | { status: "invalid_target" }
  | { status: "error" };

type DriveFileData = Awaited<ReturnType<DriveFilesClient["files"]["get"]>>["data"];

/** Trường log an toàn: tên lỗi, mã HTTP, và `reason` nếu nằm trong danh sách cố định. */
export function logFields(userId: string, error: unknown) {
  const reason = driveErrorReason(error);
  return reason === undefined
    ? { userId, ...driveErrorLogFields(error) }
    : { userId, ...driveErrorLogFields(error), reason };
}

/**
 * `files.get` một file với `fields`, quy lỗi Google về `invalid_target` theo luật của `checkTarget`
 * (404 / 403 quyền → `invalid_target`; 403 rate limit và lỗi khác ném tiếp).
 */
async function getFileOrInvalid(
  drive: DriveFilesClient,
  fileId: string,
  fields: string,
  signal: AbortSignal,
  userId: string,
): Promise<{ status: "ok"; data: DriveFileData } | { status: "invalid_target" }> {
  try {
    const { data } = await drive.files.get({ fileId, fields }, { signal });
    return { status: "ok", data };
  } catch (error) {
    const info = classifyDriveError(error);
    if (info.kind !== "google") throw error;
    if (info.status === HTTP_NOT_FOUND) return { status: "invalid_target" };
    if (info.status === HTTP_FORBIDDEN) {
      if (isDriveRateLimitReason(driveErrorReason(error))) throw error;
      console.error(FORBIDDEN_LOG_MESSAGE, logFields(userId, error));
      return { status: "invalid_target" };
    }
    throw error;
  }
}

/** File đích đọc được: chưa vào thùng rác và là Docs / Sheets / Slides; tên chuẩn hoá bằng `toDriveFileName`. */
function toTargetCheck(data: DriveFileData): TargetCheck {
  const kind = docKindFromMime(data.mimeType);
  if (data.trashed === true || kind === null || !data.mimeType) return { status: "invalid_target" };
  return {
    status: "ok",
    name: toDriveFileName(data.name ?? ""),
    kind,
    mimeType: data.mimeType,
    parents: data.parents ?? [],
  };
}

/**
 * Đọc file đích (không bật Shared drives, như các lời gọi Drive khác), mặc định với
 * `DRIVE_TARGET_FIELDS`. Lỗi Google:
 *
 * - 404 → `invalid_target`, không log.
 * - 403 có `reason` giới hạn tốc độ / hạn mức (`rateLimitExceeded`, `userRateLimitExceeded`,
 *   `dailyLimitExceeded`, `quotaExceeded`, `sharingRateLimitExceeded`) → ném tiếp (thành `error`,
 *   log như lỗi thường kèm `reason`): lỗi tạm thời, file đích không sai.
 * - 403 còn lại → `invalid_target`, log một dòng gợi ý appId. Gồm reason quyền (`forbidden`,
 *   `insufficientFilePermissions`, `appNotAuthorizedToFile`) và cả 403 không đọc được / reason
 *   lạ: với scope `drive.file`, 403 không phải rate limit gần như luôn là file chưa được cấp cho
 *   app (appId Picker sai), nên coi là lỗi quyền.
 *
 * Lỗi khác ném tiếp. File đã vào thùng rác hoặc không phải 3 loại Google → `invalid_target`.
 */
export async function checkTarget(
  drive: DriveFilesClient,
  targetId: string,
  signal: AbortSignal,
  userId: string,
  fields: string = DRIVE_TARGET_FIELDS,
): Promise<TargetCheck> {
  const read = await getFileOrInvalid(drive, targetId, fields, signal, userId);
  if (read.status !== "ok") return read;
  return toTargetCheck(read.data);
}

/**
 * Quy một id Drive (file Docs / Sheets / Slides, hoặc lối tắt — kể cả lối tắt Taskeo) về file đích
 * để gắn vào công việc (T028). Trả id, tên (chuẩn hoá như `checkTarget`) và mimeType thật **của
 * file đích**, lấy từ Drive. Một hạn tổng 10 s cho cả hai lời gọi, theo thứ tự:
 *
 * 1. Chưa có scope `drive.file` → `not_connected`, không gọi `getDrive` (không nạp `googleapis`).
 * 2. `GoogleNotConnectedError` / `GoogleScopeMissingError` / token bị thu hồi → `not_connected`, không log.
 * 3. `files.get` với `DRIVE_RESOLVE_FIELDS` (bước `get`): 404 / 403 quyền → `invalid_target`
 *    (403 rate limit → `error`, xem `checkTarget`).
 * 4. Là lối tắt → bản thân lối tắt trong thùng rác (`trashed === true`) → `invalid_target`, không
 *    gọi thêm (dù file đích còn tốt); rồi `shortcutDetails.targetId` phải khớp
 *    `DRIVE_FILE_ID_PATTERN` (thiếu / sai → `invalid_target`, không gọi thêm), rồi `checkTarget(targetId)` (bước `target`).
 *    Không phải lối tắt → kiểm trực tiếp. Đích trong thùng rác / không phải 3 loại → `invalid_target`.
 *
 * Lỗi khác hoặc quá hạn → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân loại, mã HTTP,
 * `reason` nếu thuộc danh sách cố định, `step` (`get` / `target`) nếu lỗi ở bước gọi Drive (không
 * token / URL / header / message / tên file). Không bao giờ ném.
 */
export async function resolveDriveTarget(
  userId: string,
  fileId: string,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<DriveTargetResult> {
  let step: "get" | "target" | undefined;
  const outcome = await runWithDeadline(
    async (signal): Promise<DriveTargetResult> => {
      if (!(await deps.hasDriveScope(userId))) return { status: "not_connected" };
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      signal.throwIfAborted();

      step = "get";
      const read = await getFileOrInvalid(drive, fileId, DRIVE_RESOLVE_FIELDS, signal, userId);
      if (read.status !== "ok") return read;

      if (read.data.mimeType === DRIVE_SHORTCUT_MIME) {
        // Lối tắt đã vào thùng rác: không gắn, dù file đích còn tốt (R6).
        if (read.data.trashed === true) return { status: "invalid_target" };
        const targetId = read.data.shortcutDetails?.targetId;
        if (typeof targetId !== "string" || !DRIVE_FILE_ID_PATTERN.test(targetId)) {
          return { status: "invalid_target" };
        }
        signal.throwIfAborted();
        step = "target";
        const target = await checkTarget(drive, targetId, signal, userId, DRIVE_RESOLVE_FIELDS);
        if (target.status !== "ok") return target;
        return { status: "ok", id: targetId, name: target.name, mimeType: target.mimeType };
      }

      const direct = toTargetCheck(read.data);
      if (direct.status !== "ok") return direct;
      return { status: "ok", id: fileId, name: direct.name, mimeType: direct.mimeType };
    },
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn đọc file Drive",
  );

  if (outcome.ok) return outcome.value;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  console.error(
    RESOLVE_LOG_MESSAGE,
    step ? { ...logFields(userId, outcome.error), step } : logFields(userId, outcome.error),
  );
  return { status: "error" };
}
