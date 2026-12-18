import "server-only";

// Phạm vi nạp như `drive-shortcuts.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getDrive`, sau khi đã thấy scope `drive.file`.
import { DRIVE_TARGET_STATE_FIELDS } from "@/shared/utils/drive-files";

import { runWithDeadline } from "@/core/google/deadline";
import { classifyDriveError, isDriveFileUnavailable, isRequestAbortedError, isSilentDriveError } from "@/core/google/drive-errors";
import type { DriveFilesClient } from "@/core/google/drive-folders";
import { defaultDeps, type DriveProvisionDeps } from "@/core/google/drive-provision";
import { logFields } from "./drive-target";

const LOG_MESSAGE = "[google/drive] Không kiểm được file đích của lối tắt";
const FORBIDDEN_LOG_MESSAGE =
  "[google/drive] File đích lối tắt trả 403 (kiểm tra appId Google Picker / OAuth client)";
const HTTP_FORBIDDEN = 403;

/** Số `files.get` tối đa chạy cùng lúc khi kiểm file đích. */
export const TARGET_CHECK_CONCURRENCY = 5;
/** Hạn riêng cho cả lần kiểm (ghi đè bằng `deps.totalTimeoutMs`). */
export const TARGET_CHECK_TIMEOUT_MS = 5_000;

/** `ok`: còn dùng được · `missing`: thùng rác / 404 / 403 quyền · `unknown`: không kết luận được. */
export type ShortcutTargetState = "ok" | "missing" | "unknown";

/**
 * Kiểm file đích của nhiều lối tắt (T035). Trả Map đủ mọi id (đã bỏ trùng) → trạng thái:
 *
 * - Danh sách rỗng → Map rỗng, không kiểm scope, không gọi Drive.
 * - Chưa có scope / chưa kết nối / token bị thu hồi → mọi id `unknown`, không log.
 * - Còn lại: `getDrive` một lần, rồi `files.get` `DRIVE_TARGET_STATE_FIELDS` từng id, tối đa
 *   `TARGET_CHECK_CONCURRENCY` request cùng lúc, cả lần kiểm trong `TARGET_CHECK_TIMEOUT_MS`.
 *   `trashed: true` / 404 / 403 không phải rate limit → `missing`; còn đọc được → `ok`;
 *   403 rate limit / lỗi khác → `unknown`. Hết hạn → huỷ request đang bay, id chưa xong → `unknown`.
 *
 * Có lỗi bất thường (lỗi từng id, lỗi chung hoặc quá hạn) thì log đúng một dòng: số id `unknown` và
 * trường an toàn của lỗi đầu tiên (không token / URL / tên file / id). Riêng khi có đích trả 403
 * (vẫn `missing`), log thêm đúng một dòng `{ userId, forbidden: n }` (chỉ số lượng): sai appId Google
 * Picker / OAuth client làm mọi đích 403, dòng này giúp phân biệt với file bị xoá thật (404 /
 * thùng rác không log). Client bỏ request → id chưa xong là `unknown`, không log vì việc bỏ.
 * Không bao giờ ném.
 */
export async function checkShortcutTargets(
  userId: string,
  targetIds: readonly string[],
  deps: DriveProvisionDeps = defaultDeps,
): Promise<Map<string, ShortcutTargetState>> {
  const ids = [...new Set(targetIds)];
  if (ids.length === 0) return new Map();

  const states = new Map<string, ShortcutTargetState>(ids.map((id) => [id, "unknown"]));
  let firstError: unknown;
  let hasError = false;
  let forbidden = 0;

  const outcome = await runWithDeadline(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return;
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      signal.throwIfAborted();

      const check = async (id: string): Promise<void> => {
        const { state, forbidden: isForbidden } = await checkOne(drive, id, signal, (error) => {
          if (signal.aborted || isSilentDriveError(classifyDriveError(error).kind)) return;
          if (!hasError) firstError = error;
          hasError = true;
        });
        // Kết quả về sau hạn bị bỏ: Map đã trả cho nơi gọi không được đổi nữa.
        if (signal.aborted) return;
        states.set(id, state);
        if (isForbidden) forbidden += 1;
      };

      let next = 0;
      const worker = async (): Promise<void> => {
        while (next < ids.length && !signal.aborted) {
          const id = ids[next];
          next += 1;
          if (id !== undefined) await check(id);
        }
      };
      await Promise.all(Array.from({ length: Math.min(TARGET_CHECK_CONCURRENCY, ids.length) }, worker));
    },
    deps.totalTimeoutMs ?? TARGET_CHECK_TIMEOUT_MS,
    "Quá hạn kiểm file đích của lối tắt",
  );

  // Client bỏ request không phải lỗi; lỗi thật xảy ra trước đó vẫn được log.
  if (!outcome.ok && !hasError && !isRequestAbortedError(outcome.error)) {
    if (!isSilentDriveError(classifyDriveError(outcome.error).kind)) {
      firstError = outcome.error;
      hasError = true;
    }
  }
  if (forbidden > 0) console.error(FORBIDDEN_LOG_MESSAGE, { userId, forbidden });
  if (hasError) {
    const unknown = [...states.values()].filter((state) => state === "unknown").length;
    console.error(LOG_MESSAGE, { ...logFields(userId, firstError), unknown });
  }
  return states;
}

async function checkOne(
  drive: DriveFilesClient,
  fileId: string,
  signal: AbortSignal,
  onError: (error: unknown) => void,
): Promise<{ state: ShortcutTargetState; forbidden: boolean }> {
  try {
    const { data } = await drive.files.get({ fileId, fields: DRIVE_TARGET_STATE_FIELDS }, { signal });
    return { state: data.trashed === true ? "missing" : "ok", forbidden: false };
  } catch (error) {
    if (isDriveFileUnavailable(error)) {
      return { state: "missing", forbidden: classifyDriveError(error).status === HTTP_FORBIDDEN };
    }
    onError(error);
    return { state: "unknown", forbidden: false };
  }
}
