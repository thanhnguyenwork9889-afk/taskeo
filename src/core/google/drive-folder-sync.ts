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
 * (`"<prefix> Không lưu được driveFolderId"`), không ném.
 */
export async function saveDriveFolderId(
  write: () => Promise<unknown>,
  log: DriveFolderLog,
  logContext: LogContext,
): Promise<void> {
  try {
    await write();
  } catch (error) {
    logDriveDbError(`${log.prefix} Không lưu được driveFolderId`, logContext, error);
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

/**
 * Id thư mục đã lưu có phải đã mất hẳn không (T036), qua `checkDriveFolderUsable` (không ném).
 * Chỉ `"gone"` (404 / phòng hờ: khôi phục xong vẫn trong thùng rác) → `true`: xoá id cũ rồi tạo
 * thư mục mới.
 * Còn lại dùng id cũ như trước T036: `"ok"` (còn sống / vừa khôi phục khỏi thùng rác),
 * `"not_connected"` (chưa có scope, không gọi Google) và `"error"` (5xx / quá hạn / rate limit thoáng
 * qua, đã log) — fail-open, để lỗi tạm thời không làm mất thư mục hay biến lệnh ghi thành 502.
 */
async function isStoredFolderGone(userId: string, folderId: string, expectedParent: ExpectedParent): Promise<boolean> {
  return (await checkDriveFolderUsable(userId, folderId, undefined, expectedParent)) === "gone";
}

/**
 * Id thư mục Drive của không gian.
 *
 * - Đã có id → kiểm thư mục (`isStoredFolderGone`): chưa mất (kể cả lỗi khi kiểm) → id cũ; mất →
 *   xoá id cũ **có điều kiện** (`driveFolderId: <id cũ>`, không xoá id mà request khác vừa ghi)
 *   rồi đi tiếp đường tạo bù bên dưới. Đọc lại vẫn ra id cũ (xoá lỗi) → `null`.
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
    if (!(await isStoredFolderGone(userId, oldId, { kind: "root" }))) return oldId;
    await saveDriveFolderId(
      () =>
        prisma.space.updateMany({
          where: { id: space.id, userId, driveFolderId: oldId },
          data: { driveFolderId: null },
        }),
      log,
      logContext,
    );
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
  return rereadDriveFolderId(
    () => prisma.space.findFirst({ where: { id: space.id, userId }, select: { driveFolderId: true } }),
    `${log.prefix} Không đọc lại được driveFolderId của không gian`,
    logContext,
    oldId,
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
 *   → xoá id cũ có điều kiện (`driveFolderId: <id cũ>`) rồi tạo bù; đọc lại vẫn ra id cũ → `null`.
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
    if (!(await isStoredFolderGone(userId, oldId, { kind: "folder", id: parentFolderId }))) return oldId;
    await saveDriveFolderId(
      () =>
        prisma.project.updateMany({
          where: { id: project.id, userId, driveFolderId: oldId },
          data: { driveFolderId: null },
        }),
      log,
      logContext,
    );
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
  return rereadDriveFolderId(
    () => prisma.project.findFirst({ where: { id: project.id, userId }, select: { driveFolderId: true } }),
    `${log.prefix} Không đọc lại được driveFolderId của dự án`,
    logContext,
    oldId,
  );
}
