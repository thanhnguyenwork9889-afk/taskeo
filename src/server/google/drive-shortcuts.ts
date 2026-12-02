import "server-only";

// Phạm vi nạp như `drive-files.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getDrive`, sau khi đã thấy scope `drive.file`.
import {
  DRIVE_SHORTCUT_CREATE_FIELDS,
  DRIVE_SHORTCUT_MIME,
  SHORTCUT_KIND_PROPERTY,
  buildShortcutLookupQuery,
  pickRawDriveFile,
  type RawDriveFile,
} from "@/domain/drive-files";

import { runWithDeadline } from "./deadline";
import { classifyDriveError, isSilentDriveError } from "./drive-errors";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "./drive-provision";
import { checkTarget, logFields } from "./drive-target";

const LOG_MESSAGE = "[google/drive] Không gắn được lối tắt Drive";

/** Trường xin khi tìm lối tắt có sẵn: cần `parents` để lọc theo thư mục trong code. */
const SHORTCUT_LOOKUP_FIELDS = "files(id,parents)";
/** Số lối tắt tối đa tới cùng một đích đọc về trong một lần (đủ cho thực tế, không phân trang). */
const SHORTCUT_LOOKUP_PAGE_SIZE = 100;

export type DriveShortcutResult =
  | { status: "ok"; file: RawDriveFile }
  | { status: "not_connected" }
  | { status: "invalid_target" }
  | { status: "already_attached" }
  | { status: "error" };

export interface DriveShortcutInput {
  /** ID file đích (Google Picker trả về, đã kiểm bằng `driveFileIdSchema` ở nơi gọi). */
  targetId: string;
  /** Thư mục Drive cha (thư mục không gian / dự án). */
  parentId: string;
}

/** Drive trả về lối tắt vừa tạo mà không có `id`. */
export class DriveShortcutMissingIdError extends Error {
  constructor() {
    super("Drive không trả id lối tắt vừa tạo");
    this.name = "DriveShortcutMissingIdError";
  }
}

/**
 * Gắn file Google Docs / Sheets / Slides có sẵn (user chọn qua Google Picker) vào thư mục
 * `parentId` bằng một lối tắt Drive, trả lối tắt vừa tạo (chỉ các trường `DRIVE_SHORTCUT_CREATE_FIELDS`).
 * Một hạn tổng 10 s, theo thứ tự:
 *
 * 1. Chưa có scope `drive.file` → `not_connected`, không gọi `getDrive` (không nạp `googleapis`).
 * 2. `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log.
 * 3. Đích 404 / 403 do quyền, đã vào thùng rác hoặc không phải 3 loại Google → `invalid_target`
 *    (403 do rate limit / hạn mức → `error`, xem `checkTarget`).
 * 4. Đích đã nằm trong thư mục, hoặc đã có lối tắt tới nó trong thư mục → `already_attached`
 *    (tìm lối tắt theo `targetId` rồi lọc `parents` trong code, tối đa `SHORTCUT_LOOKUP_PAGE_SIZE`).
 * 5. Tạo lối tắt (gắn `appProperties.taskeoTargetKind` để lọc theo loại); thiếu `id` → `error`.
 *
 * Lỗi khác hoặc quá hạn → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân loại, mã HTTP,
 * `reason` nếu thuộc danh sách cố định, `step` (`get` / `lookup` / `create`) nếu lỗi ở bước gọi Drive (không token / URL / header / message / tên file). Không bao giờ ném. Kiểm-rồi-tạo không nguyên tử: hai
 * request đồng thời có thể tạo hai lối tắt.
 */
export async function attachDriveShortcut(
  userId: string,
  { targetId, parentId }: DriveShortcutInput,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<DriveShortcutResult> {
  // Bước Drive đang chạy khi lỗi: ghi vào log để biết 400 / 403 đến từ get, lookup hay create.
  let step: "get" | "lookup" | "create" | undefined;
  const outcome = await runWithDeadline(
    async (signal): Promise<DriveShortcutResult> => {
      if (!(await deps.hasDriveScope(userId))) return { status: "not_connected" };
      signal.throwIfAborted();
      const drive = await deps.getDrive(userId);
      signal.throwIfAborted();

      step = "get";
      const target = await checkTarget(drive, targetId, signal, userId);
      if (target.status !== "ok") return target;
      if (target.parents.includes(parentId)) return { status: "already_attached" };
      signal.throwIfAborted();

      step = "lookup";
      // Drive trả 400 nếu gộp `shortcutDetails.targetId` với `in parents` trong `q`: lọc thư mục ở đây.
      const existing = await drive.files.list(
        {
          q: buildShortcutLookupQuery(targetId),
          pageSize: SHORTCUT_LOOKUP_PAGE_SIZE,
          fields: SHORTCUT_LOOKUP_FIELDS,
          spaces: "drive",
        },
        { signal },
      );
      const inParent = (existing.data.files ?? []).some((file) => (file.parents ?? []).includes(parentId));
      if (inParent) return { status: "already_attached" };
      signal.throwIfAborted();

      step = "create";
      const res = await drive.files.create(
        {
          requestBody: {
            name: target.name,
            mimeType: DRIVE_SHORTCUT_MIME,
            parents: [parentId],
            shortcutDetails: { targetId },
            appProperties: { [SHORTCUT_KIND_PROPERTY]: target.kind },
          },
          fields: DRIVE_SHORTCUT_CREATE_FIELDS,
        },
        { signal },
      );
      if (!res.data.id) throw new DriveShortcutMissingIdError();
      return { status: "ok", file: pickRawDriveFile(res.data) };
    },
    deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
    "Quá hạn gắn lối tắt Drive",
  );

  if (outcome.ok) return outcome.value;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  console.error(LOG_MESSAGE, step ? { ...logFields(userId, outcome.error), step } : logFields(userId, outcome.error));
  return { status: "error" };
}
