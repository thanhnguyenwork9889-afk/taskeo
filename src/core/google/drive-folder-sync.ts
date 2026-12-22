import "server-only";
import { prisma } from "@/core/db";
import { checkDriveFolderUsable, type ExpectedParent } from "@/core/google/drive-folder-trash";
import { provisionProjectFolder, provisionSpaceFolder } from "@/core/google/drive-provision";

/**
 * Cấu hình log cho phần Drive: `prefix` đứng đầu thông điệp (ví dụ `"[projects]"`), `context` gộp
 * thêm vào object log (ví dụ `projectId` của dự án vừa tạo). Log luôn có `userId`, `spaceId`.
 */
export interface DriveFolderLog {
  prefix: string;
  context?: Record<string, string>;
}

export interface SpaceFolderTarget {
  id: string;
  name: string;
  driveFolderId: string | null;
}

export interface ProjectFolderTarget {
  id: string;
  name: string;
  driveFolderId: string | null;
}

type LogContext = Record<string, string>;

/** Log lỗi DB phần Drive: chỉ tên lỗi, không `message` (có thể chứa dữ liệu / chi tiết Prisma). */
function logDriveDbError(message: string, logContext: LogContext, error: unknown): void {
  console.error(message, { ...logContext, error: error instanceof Error ? error.name : "unknown" });
}

/**
 * Chạy một lệnh ghi id thư mục Drive best-effort: lỗi chỉ log an toàn
 * (`"<prefix> Không lưu được driveFolderId"`), không ném. Trả số dòng đã ghi (`count` của `updateMany`),
 * hoặc `null` khi lỗi.
 */
export async function saveDriveFolderId(
  write: () => Promise<{ count: number }>,
  log: DriveFolderLog,
  logContext: LogContext,
): Promise<number | null> {
  try {
    return (await write()).count;
  } catch (error) {
    logDriveDbError(`${log.prefix} Không lưu được driveFolderId`, logContext, error);
    return null;
  }
}

/**
 * Đọc lại id đã lưu; lỗi → log an toàn, `null`. `goneId` (id cũ vừa kiểm là `"gone"`): đọc lại vẫn
 * ra đúng id đó nghĩa là bước xoá id cũ đã lỗi (ghi có điều kiện không khớp) → `null`, không trả
 * về thư mục đã biết là mất.
 */
async function rereadDriveFolderId(
  read: () => Promise<{ driveFolderId: string | null } | null>,
  message: string,
  logContext: LogContext,
  goneId: string | null,
): Promise<string | null> {
  try {
    const stored = (await read())?.driveFolderId ?? null;
    return stored !== null && stored === goneId ? null : stored;
  } catch (error) {
    logDriveDbError(message, logContext, error);
    return null;
  }
}

/** Kết quả kiểm thư mục đã lưu cho `ensure*FolderId`: dùng id cũ, tạo bù, hay dừng (`null`). */
type StoredFolderVerdict = "use" | "recreate" | "stop";

/**
 * Kiểm id thư mục đã lưu (T036) qua `checkDriveFolderUsable` (không ném):
 * - `"gone"` (404 / phòng hờ: khôi phục xong vẫn trong thùng rác) → `"recreate"`: xoá id cũ rồi tạo thư mục mới.
 * - `"restore_failed"` (thư mục đang trong thùng rác, khôi phục lỗi 5xx / quá hạn; T126) → `"stop"`: dùng id cũ
 *   thì file ghi vào sẽ vô hình, tạo thư mục mới thì bỏ rơi thư mục cũ; nơi gọi trả `null` (người dùng thử lại).
 * - Còn lại → `"use"` như trước T036: `"ok"` (còn sống / vừa khôi phục), `"not_connected"` (chưa có scope, không
 *   gọi Google) và `"error"` (lỗi ở bước đọc trạng thái, 5xx / quá hạn / rate limit thoáng qua, đã log) —
 *   fail-open, để lỗi tạm thời không làm mất thư mục hay biến lệnh ghi thành 502.
 */
async function checkStoredFolder(userId: string, folderId: string, expectedParent: ExpectedParent): Promise<StoredFolderVerdict> {
  const usability = await checkDriveFolderUsable(userId, folderId, undefined, expectedParent);
  if (usability === "gone") return "recreate";
  return usability === "restore_failed" ? "stop" : "use";
}

/**
 * Id thư mục Drive của không gian.
 *
 * - Đã có id → kiểm thư mục (`checkStoredFolder`): chưa mất (kể cả lỗi khi đọc trạng thái) → id cũ; đang trong thùng rác mà khôi phục lỗi → `null`; mất →
 *   xoá id cũ **có điều kiện** (`driveFolderId: <id cũ>`, không xoá id mà request khác vừa ghi).
 *   Xoá được đúng một dòng → đi tiếp đường tạo bù bên dưới. Không xoá được (0 dòng: request khác đã đổi id
 *   trước; hoặc lỗi DB) → **không tạo thư mục** (sẽ thành thư mục mồ côi) mà đọc lại id đang lưu: id của
 *   request kia, hoặc `null` nếu vẫn là id cũ đã mất.
 * - Chưa có (hoặc vừa xoá) → tạo bù, ghi có điều kiện (`driveFolderId: null`, không đè id ghi đồng
 *   thời) rồi đọc lại id đã lưu: request thua cuộc đua dùng thư mục của request thắng (thư mục của
 *   nó thành thư mục rỗng mồ côi — chấp nhận), để thư mục con luôn nằm trong thư mục mà
 *   `Space.driveFolderId` trỏ tới.
 *
 * `null` khi không tạo được, đọc lại lỗi / vẫn ra id đã mất hoặc không gian đã bị xoá. Không bao
 * giờ ném.
 */
export async function ensureSpaceFolderId(
  userId: string,
  space: SpaceFolderTarget,
  log: DriveFolderLog,
): Promise<string | null> {
  const logContext = { userId, spaceId: space.id, ...log.context };
  const oldId = space.driveFolderId;
  if (oldId) {
    const verdict = await checkStoredFolder(userId, oldId, { kind: "root" });
    if (verdict === "use") return oldId;
    if (verdict === "stop") return null;
    const cleared = await saveDriveFolderId(
      () =>
        prisma.space.updateMany({
          where: { id: space.id, userId, driveFolderId: oldId },
          data: { driveFolderId: null },
        }),
      log,
      logContext,
    );
    if (cleared !== 1) return rereadSpaceFolderId(userId, space.id, log, logContext, oldId);
  }
  const created = await provisionSpaceFolder(userId, { id: space.id, name: space.name });
  if (!created) return null;
  await saveDriveFolderId(
    () =>
      prisma.space.updateMany({
        where: { id: space.id, userId, driveFolderId: null },
        data: { driveFolderId: created },
      }),
    log,
    logContext,
  );
  return rereadSpaceFolderId(userId, space.id, log, logContext, oldId);
}

function rereadSpaceFolderId(
  userId: string,
  spaceId: string,
  log: DriveFolderLog,
  logContext: LogContext,
  goneId: string | null,
): Promise<string | null> {
  return rereadDriveFolderId(
    () => prisma.space.findFirst({ where: { id: spaceId, userId }, select: { driveFolderId: true } }),
    `${log.prefix} Không đọc lại được driveFolderId của không gian`,
    logContext,
    goneId,
  );
}

/**
 * Id thư mục Drive của dự án (nằm trong thư mục không gian). Luôn bảo đảm thư mục không gian
 * **trước** qua `ensureSpaceFolderId` (kiểm / khôi phục / tạo bù; khôi phục thư mục cha cũng kéo
 * thư mục con ra khỏi thùng rác) — `null` thì dừng, không kiểm thư mục dự án. Ngoại lệ: kiểm thư mục
 * không gian lỗi (fail-open → id cũ) mà nó vẫn trong thùng rác thì bước dưới khôi phục riêng thư
 * mục dự án → Drive đưa nó ra gốc "Drive của tôi" (ngoài "Taskeo"), id giữ nguyên.
 *
 * - Dự án đã có id → kiểm cùng quy tắc như không gian: chưa mất (kể cả lỗi khi kiểm) → id cũ; mất
 *   → xoá id cũ có điều kiện (`driveFolderId: <id cũ>`); xoá được đúng một dòng thì tạo bù, không thì
 *   không tạo (tránh thư mục mồ côi) mà đọc lại: id request khác vừa ghi, hoặc `null` nếu vẫn là id cũ.
 * - Tạo bù: tạo thư mục dự án trong thư mục không gian vừa bảo đảm, ghi có điều kiện rồi đọc lại —
 *   cùng cách xử lý cuộc đua như không gian.
 *
 * `project` phải thuộc `space` (nơi gọi đã kiểm). `null` khi bất kỳ bước nào không thành; không
 * bao giờ ném.
 */
export async function ensureProjectFolderId(
  userId: string,
  target: { space: SpaceFolderTarget; project: ProjectFolderTarget },
  log: DriveFolderLog,
): Promise<string | null> {
  const { space, project } = target;
  const projectLog = { ...log, context: { projectId: project.id, ...log.context } };
  const logContext = { userId, spaceId: space.id, ...projectLog.context };
  const parentFolderId = await ensureSpaceFolderId(userId, space, projectLog);
  if (!parentFolderId) return null;
  const oldId = project.driveFolderId;
  if (oldId) {
    const verdict = await checkStoredFolder(userId, oldId, { kind: "folder", id: parentFolderId });
    if (verdict === "use") return oldId;
    if (verdict === "stop") return null;
    const cleared = await saveDriveFolderId(
      () =>
        prisma.project.updateMany({
          where: { id: project.id, userId, driveFolderId: oldId },
          data: { driveFolderId: null },
        }),
      log,
      logContext,
    );
    if (cleared !== 1) return rereadProjectFolderId(userId, project.id, log, logContext, oldId);
  }
  const created = await provisionProjectFolder(userId, {
    spaceId: space.id,
    parentFolderId,
    project: { id: project.id, name: project.name },
  });
  if (!created) return null;
  await saveDriveFolderId(
    () =>
      prisma.project.updateMany({
        where: { id: project.id, userId, driveFolderId: null },
        data: { driveFolderId: created },
      }),
    log,
    logContext,
  );
  return rereadProjectFolderId(userId, project.id, log, logContext, oldId);
}

function rereadProjectFolderId(
  userId: string,
  projectId: string,
  log: DriveFolderLog,
  logContext: LogContext,
  goneId: string | null,
): Promise<string | null> {
  return rereadDriveFolderId(
    () => prisma.project.findFirst({ where: { id: projectId, userId }, select: { driveFolderId: true } }),
    `${log.prefix} Không đọc lại được driveFolderId của dự án`,
    logContext,
    goneId,
  );
}
