import "server-only";

// Phạm vi nạp như `drive-provision.ts`: chỉ `import type` từ googleapis; `./client` và `googleapis`
// chỉ được import động trong `defaultDeps.getDrive`, sau khi đã thấy scope `drive.file`.
import { runWithDeadline } from "./deadline";
import { classifyDriveError, driveErrorLogFields, isSilentDriveError } from "./drive-errors";
import { ensureRootFolder, type DriveFilesClient, type DriveRequestOptions } from "./drive-folders";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "./drive-provision";

const LOG_MESSAGE = "[google/drive] Không kiểm được thư mục Drive";
const HTTP_NOT_FOUND = 404;
const FOLDER_STATE_FIELDS = "id,trashed";
const RESTORED_FOLDER_FIELDS = "id,trashed,parents";
const REPARENT_FIELDS = "id";

/**
 * Thư mục cha đúng của thư mục vừa khôi phục (T085): thư mục gốc "Taskeo" của app (tìm, chưa có thì tạo)
 * cho thư mục không gian, hoặc một thư mục cụ thể (thư mục không gian) cho thư mục dự án.
 */
export type ExpectedParent = { kind: "root" } | { kind: "folder"; id: string };

/** Chỉ lỗi gaxios 404 (thư mục đã bị xoá vĩnh viễn / không tồn tại). 403 KHÔNG tính. */
function isNotFound(error: unknown): boolean {
  const info = classifyDriveError(error);
  return info.kind === "google" && info.status === HTTP_NOT_FOUND;
}

/**
 * Bảo đảm thư mục Drive `folderId` dùng được để ghi vào (T036):
 *
 * - `files.get(fields: "id,trashed")`: không nằm trong thùng rác → `"ok"`, không gọi `update`.
 * - Trong thùng rác → `files.update { trashed: false }` (xin lại `id,trashed`) → `"ok"`. Thư mục
 *   con bị trash theo cha cũng khôi phục được: Drive chuyển nó ra gốc "Drive của tôi" (nằm ngoài
 *   "Taskeo"), giữ id (kiểm tay T043). Có `expectedParent` (T085) thì sau khi khôi phục đưa nó về lại đúng
 *   thư mục cha (`addParents` / `removeParents`); đưa về không được → lỗi lan ra như mọi lỗi Drive (nơi gọi
 *   fail-open dùng id cũ, thư mục vẫn dùng được, chỉ nằm sai chỗ). Phòng hờ (chưa gặp thật): phản hồi vẫn `trashed: true` →
 *   `"gone"` để nơi gọi tạo thư mục mới thay vì ghi vào thùng rác.
 * - `get` trả 404 → `"gone"`. Chỉ 404: 403 (rate limit / quyền) không đủ để kết luận thư mục mất,
 *   nên lan ra như mọi lỗi khác (kể cả lỗi của `update`) cho nơi gọi xử lý.
 *
 * `signal` đã huỷ → ném trước khi gọi Drive; huỷ giữa chừng → không gọi `update`.
 */
export async function ensureDriveFolderUsable(
  drive: DriveFilesClient,
  folderId: string,
  { signal }: DriveRequestOptions = {},
  expectedParent?: ExpectedParent,
): Promise<"ok" | "gone"> {
  return ensureUsable(drive, folderId, signal, undefined, expectedParent);
}

/** Id thư mục cha đích; `kind: "root"` tìm / tạo thư mục gốc "Taskeo". */
function expectedParentId(drive: DriveFilesClient, expected: ExpectedParent, signal: AbortSignal | undefined): Promise<string> {
  return expected.kind === "folder" ? Promise.resolve(expected.id) : ensureRootFolder(drive, { signal });
}

/**
 * Thư mục vừa khôi phục: nếu `parents` chưa có thư mục cha đúng thì chuyển nó vào đó và bỏ các cha cũ
 * (thường là gốc "Drive của tôi" mà Drive đã đặt). Đã có cha đúng → không gọi `update`.
 */
async function reparentRestored(
  drive: DriveFilesClient,
  folderId: string,
  parents: readonly string[],
  expected: ExpectedParent,
  signal: AbortSignal | undefined,
  onReparent?: () => void,
): Promise<void> {
  onReparent?.();
  const parentId = await expectedParentId(drive, expected, signal);
  if (parents.includes(parentId)) return;
  signal?.throwIfAborted();
  await drive.files.update(
    {
      fileId: folderId,
      addParents: parentId,
      ...(parents.length > 0 && { removeParents: parents.join(",") }),
      fields: REPARENT_FIELDS,
    },
    { signal },
  );
}

/** Thân của `ensureDriveFolderUsable`; `onUntrash` báo cho nơi gọi biết sắp gọi `update` (để log `step`). */
async function ensureUsable(
  drive: DriveFilesClient,
  folderId: string,
  signal: AbortSignal | undefined,
  onUntrash?: () => void,
  expectedParent?: ExpectedParent,
  onReparent?: () => void,
): Promise<"ok" | "gone"> {
  signal?.throwIfAborted();
  let trashed: boolean;
  try {
    const { data } = await drive.files.get({ fileId: folderId, fields: FOLDER_STATE_FIELDS }, { signal });
    trashed = data.trashed === true;
  } catch (error) {
    if (isNotFound(error)) return "gone";
    throw error;
  }
  if (!trashed) return "ok";

  signal?.throwIfAborted();
  onUntrash?.();
  const { data } = await drive.files.update(
    { fileId: folderId, requestBody: { trashed: false }, fields: expectedParent ? RESTORED_FOLDER_FIELDS : FOLDER_STATE_FIELDS },
    { signal },
  );
  if (data.trashed === true) return "gone";
  if (expectedParent) await reparentRestored(drive, folderId, data.parents ?? [], expectedParent, signal, onReparent);
  return "ok";
}

/**
 * `ok`: dùng được (còn sống hoặc vừa khôi phục, kể cả thư mục con bị trash theo cha: Drive chuyển
 * nó ra gốc "Drive của tôi") · `gone`: 404, hoặc (phòng hờ, chưa gặp thật) khôi phục xong vẫn
 * `trashed: true` · `not_connected`: chưa có scope `drive.file` / chưa kết nối / token bị thu hồi ·
 * `error`: lỗi khác hoặc quá hạn (chưa biết thư mục có đang trong thùng rác không) ·
 * `restore_failed`: **biết** thư mục đang trong thùng rác nhưng khôi phục (`update`) lỗi / quá hạn, nên
 * ghi file vào nó sẽ thành file vô hình (T126).
 */
export type FolderUsability = "ok" | "gone" | "not_connected" | "error" | "restore_failed";

/**
 * Bọc `ensureDriveFolderUsable` theo user, best-effort như `drive-provision.ts`:
 *
 * - Chưa có scope `drive.file` → `"not_connected"`, không gọi `getDrive` (không nạp `googleapis`).
 * - Cả chuỗi chạy trong hạn tổng `DRIVE_TOTAL_TIMEOUT_MS` (hoặc `deps.totalTimeoutMs`); hết hạn thì
 *   huỷ request đang bay.
 * - Chưa kết nối / thiếu scope / token bị thu hồi → `"not_connected"`, không log.
 * - Lỗi khác / quá hạn → `"error"` và log đúng một dòng `{ userId, step, ...driveErrorLogFields }`
 *   (`step`: `"get"`, `"untrash"` hoặc `"reparent"`); riêng lỗi ở bước `"untrash"` → `"restore_failed"`. Không log `message` / URL / header / token / id thư mục.
 *
 * Không bao giờ ném.
 */
export async function checkDriveFolderUsable(
  userId: string,
  folderId: string,
  deps: DriveProvisionDeps = defaultDeps,
  expectedParent?: ExpectedParent,
): Promise<FolderUsability> {
  // Object thay cho biến `let`: các closure gán `phase.step`, còn TypeScript không thu hẹp kiểu thành "get".
  const phase: { step: "get" | "untrash" | "reparent" } = { step: "get" };
  const outcome = await runWithDeadline<FolderUsability>(
    async (signal) => {
      if (!(await deps.hasDriveScope(userId))) return "not_connected";
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      return ensureUsable(
        drive,
        folderId,
        signal,
        () => {
          phase.step = "untrash";
        },
        expectedParent,
        () => {
          phase.step = "reparent";
        },
      );
    },
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn kiểm thư mục Drive",
  );
  if (outcome.ok) return outcome.value;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return "not_connected";
  console.error(LOG_MESSAGE, { userId, step: phase.step, ...driveErrorLogFields(outcome.error) });
  return phase.step === "untrash" ? "restore_failed" : "error";
}
