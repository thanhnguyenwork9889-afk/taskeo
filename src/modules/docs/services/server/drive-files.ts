import "server-only";
import {
  buildDriveFilesQuery,
  buildFolderIndex,
  chunk,
  DRIVE_PARENTS_PER_QUERY,
  driveTargetId,
  mergeRecent,
  toDriveFileItem,
  toDriveFileName,
  withTargetState,
  type RawDriveFile,
} from "@/shared/utils/drive-files";
import type { DocKind, DriveFileItem } from "@/shared/types/types";
import { FILE_LIST_MAX, type AttachFileInput, type CreateFileInput } from "@/shared/schemas/validation";
import { prisma } from "@/core/db";
import { MIN_CREATE_FILE_BUDGET_MS } from "@/shared/constants/timeouts";
import { remainingGoogleDeadlineMs } from "@/core/google/deadline";
import { ensureProjectFolderId, ensureSpaceFolderId } from "@/core/google/drive-folder-sync";
import { driveErrorLogFields } from "@/core/google/drive-errors";
import { createDriveFile, listDriveFiles } from "./google-drive-files";
import type { checkShortcutTargets } from "./drive-shortcut-targets";
import type { attachDriveShortcut, unlinkDriveShortcut } from "./drive-shortcuts";
import { hasGoogleScope } from "@/core/google/granted-scopes";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { MAX_PROJECTS_PER_SPACE, MAX_SPACES } from "@/shared/constants/limits";

// Phạm vi nạp: module này chỉ được `GET` / `POST /api/files` (và `POST /api/files/attach`) import động
// sau khi đã có phiên (chế độ `configured`), nên chế độ demo không bao giờ nạp
// `@/modules/docs/services/server/google-drive-files` / Prisma. `./google/drive-shortcuts` chỉ được import động khi gắn /
// bỏ gắn; `./google/drive-shortcut-targets` chỉ khi liệt kê có phạm vi và có lối tắt.

export interface ListFilesParams {
  spaceId?: string;
  projectId?: string;
  kind?: DocKind;
  limit: number;
  /** Con trỏ trang (ISO UTC): chỉ file sửa trước mốc này. */
  before?: string;
}

export type ListFilesResult =
  | { ok: true; files: DriveFileItem[] }
  | { ok: false; reason: "not_found" | "drive_not_connected" | "drive_error" };

export interface ListFilesDeps {
  listDriveFiles: typeof listDriveFiles;
  /** Kiểm file đích của lối tắt (T035); chỉ gọi khi lọc theo `spaceId` / `projectId`. */
  checkShortcutTargets: typeof checkShortcutTargets;
}

const defaultDeps: ListFilesDeps = {
  listDriveFiles,
  // Import động: danh sách không lọc / không có lối tắt không nạp module kiểm đích.
  checkShortcutTargets: async (userId, targetIds) => {
    const { checkShortcutTargets } = await import("./drive-shortcut-targets");
    return checkShortcutTargets(userId, targetIds);
  },
};

/** Kế hoạch gọi Drive: thư mục được phép (index) + các chuỗi `q` + `pageSize` mỗi `q`. */
interface DrivePlan {
  index: ReturnType<typeof buildFolderIndex>;
  queries: string[];
  pageSize: number;
}

const projectSelect = { id: true, name: true, driveFolderId: true } as const;

/** Lọc thêm userId: dự án luôn thuộc không gian của chính user, nhưng không dựa vào điều đó. */
function scopedProjects(userId: string) {
  return { where: { userId }, take: MAX_PROJECTS_PER_SPACE, select: projectSelect };
}

/**
 * Chọn phạm vi thư mục theo bộ lọc, chỉ truy vấn đúng phần bộ lọc cần; `null` khi `spaceId` /
 * `projectId` không thuộc user. Index chỉ gồm thư mục trong phạm vi lọc, nên file có nhiều cha vẫn
 * không lọt ra ngoài phạm vi.
 */
async function planDriveQuery(userId: string, params: ListFilesParams): Promise<DrivePlan | null> {
  const { spaceId, projectId, kind, limit, before } = params;

  if (projectId) {
    const project = await prisma.project.findFirst({
      // Dự án lẫn không gian chứa nó đều phải thuộc user.
      where: { id: projectId, userId, space: { userId } },
      select: { ...projectSelect, space: { select: { id: true, name: true } } },
    });
    if (!project) return null;
    const { space, ...folder } = project;
    // Chỉ thư mục dự án: file nằm thẳng trong thư mục không gian không thuộc phạm vi dự án.
    const index = buildFolderIndex([{ ...space, driveFolderId: null, projects: [folder] }]);
    return { index, queries: parentQueries(index, kind, before), pageSize: limit };
  }

  if (spaceId) {
    const space = await prisma.space.findFirst({
      where: { id: spaceId, userId },
      select: { ...projectSelect, projects: scopedProjects(userId) },
    });
    if (!space) return null;
    const index = buildFolderIndex([space]);
    return { index, queries: parentQueries(index, kind, before), pageSize: limit };
  }

  // Không lọc: `q` không kèm parents (hàng trăm thư mục không vừa một `q`); lấy FILE_LIST_MAX file
  // mới nhất rồi giữ file nằm trong thư mục của user qua index.
  const index = buildFolderIndex(await loadAllFolders(userId));
  const queries = index.size === 0 ? [] : [buildDriveFilesQuery({ kind, modifiedBefore: before })];
  return { index, queries, pageSize: FILE_LIST_MAX };
}

/** Một khối thư mục cha cùng `q` dựng từ chính các thư mục đó (không thể lệch nhau). */
export interface ParentBlock {
  parentIds: string[];
  q: string;
}

/** Mỗi khối DRIVE_PARENTS_PER_QUERY thư mục một `q`; không có thư mục → không khối nào. */
export function parentBlocks(index: ReadonlyMap<string, unknown>, kind?: DocKind, modifiedBefore?: string): ParentBlock[] {
  return chunk([...index.keys()], DRIVE_PARENTS_PER_QUERY).map((parentIds) => ({
    parentIds,
    q: buildDriveFilesQuery({ kind, parentIds, modifiedBefore }),
  }));
}

/** Một `q` cho mỗi khối DRIVE_PARENTS_PER_QUERY thư mục; không có thư mục → không `q` nào. */
export function parentQueries(index: ReadonlyMap<string, unknown>, kind?: DocKind, modifiedBefore?: string): string[] {
  return parentBlocks(index, kind, modifiedBefore).map((block) => block.q);
}

/** Không gian + dự án của user (thư mục để lọc kết quả không lọc, để bỏ gắn và để đếm file). */
export function loadAllFolders(userId: string) {
  return prisma.space.findMany({
    where: { userId },
    take: MAX_SPACES,
    select: { ...projectSelect, projects: scopedProjects(userId) },
  });
}

export type FolderSpaceRows = Awaited<ReturnType<typeof loadAllFolders>>;

/**
 * Đặt `targetMissing` cho lối tắt có file đích `missing` (T035). Chỉ kiểm các file thật sự trả về;
 * không có lối tắt (suy được id đích) → không gọi Drive. `unknown` → không đặt cờ (fail-open);
 * việc kiểm ném lỗi → trả `files` nguyên vẹn, log một dòng an toàn.
 */
async function markMissingTargets(
  userId: string,
  files: DriveFileItem[],
  deps: ListFilesDeps,
): Promise<DriveFileItem[]> {
  const targetIds = files
    .filter((file) => file.shortcut)
    .map(driveTargetId)
    .filter((id): id is string => id !== null);
  if (targetIds.length === 0) return files;
  let states: Awaited<ReturnType<ListFilesDeps["checkShortcutTargets"]>>;
  try {
    states = await deps.checkShortcutTargets(userId, targetIds);
  } catch (error) {
    // Fail-open: nạp module / gọi kiểm lỗi → trả danh sách không cờ. Chỉ log tên lỗi đã phân loại.
    console.error(`${FILES_LOG.prefix} Không kiểm được file đích của lối tắt`, {
      userId,
      ...driveErrorLogFields(error),
    });
    return files;
  }
  const missing = new Set([...states].filter(([, state]) => state === "missing").map(([id]) => id));
  return withTargetState(files, missing);
}

/**
 * File Google Docs / Sheets / Slides trong thư mục Drive của user, mới sửa nhất trước, tối đa
 * `limit`. `projectId` → thư mục dự án; `spaceId` → thư mục không gian + thư mục các dự án của nó;
 * không lọc → mọi thư mục của user. Chưa có thư mục nào trong phạm vi → `[]`, không gọi Google.
 * Lối tắt có file đích đã mất được đặt `targetMissing: true` ở mọi cách lọc, kể cả không lọc (T083); số file
 * cần kiểm bị chặn bởi `limit` và hạn kiểm riêng của `checkShortcutTargets`.
 * `deps` thiếu trường nào thì dùng mặc định trường đó.
 */
export async function listFiles(
  userId: string,
  params: ListFilesParams,
  overrides: Partial<ListFilesDeps> = {},
): Promise<ListFilesResult> {
  const deps: ListFilesDeps = { ...defaultDeps, ...overrides };
  const plan = await planDriveQuery(userId, params);
  if (!plan) return { ok: false, reason: "not_found" };
  if (plan.queries.length === 0) return { ok: true, files: [] };

  const result = await deps.listDriveFiles(userId, plan.queries, plan.pageSize);
  if (result.status === "not_connected") return { ok: false, reason: "drive_not_connected" };
  if (result.status === "error") return { ok: false, reason: "drive_error" };

  // `kind` lọc lại theo đích: lối tắt được lọc qua `appProperties`, có thể lệch với `targetMimeType`.
  const items = result.files
    .map((file) => toDriveFileItem(file, plan.index))
    .filter((item): item is DriveFileItem => item !== null && (!params.kind || item.kind === params.kind));
  const files = mergeRecent([items], params.limit);
  return { ok: true, files: await markMissingTargets(userId, files, deps) };
}

export type CreateFileResult =
  | { ok: true; file: DriveFileItem }
  | { ok: false; reason: "not_found" | "drive_not_connected" | "drive_error" };

/** Phụ thuộc chung để chọn / tạo bù thư mục đích (dùng cho cả tạo file và gắn lối tắt). */
export interface TargetFolderDeps {
  /** User đã cấp scope `drive.file` chưa — hỏi trước mọi lần tạo file / gắn lối tắt. */
  hasDriveScope(userId: string): Promise<boolean>;
  ensureSpaceFolderId: typeof ensureSpaceFolderId;
  ensureProjectFolderId: typeof ensureProjectFolderId;
  /** Giờ dự phòng khi Drive không trả `modifiedTime` (test ghi đè). */
  now?: () => Date;
}

export interface CreateFileDeps extends TargetFolderDeps {
  createDriveFile: typeof createDriveFile;
}

const defaultFolderDeps: TargetFolderDeps = {
  hasDriveScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.drive),
  ensureSpaceFolderId,
  ensureProjectFolderId,
};

const defaultCreateDeps: CreateFileDeps = { ...defaultFolderDeps, createDriveFile };

const FILES_LOG = { prefix: "[files]" } as const;

type FolderRow = { id: string; name: string; driveFolderId: string | null };

interface CreateTarget {
  space: FolderRow;
  project: FolderRow | null;
}

/** Không gian (và dự án, nếu có) thuộc user; dự án phải nằm trong đúng `spaceId`. `null` → not_found. */
async function loadCreateTarget(
  userId: string,
  input: { spaceId: string; projectId?: string },
): Promise<CreateTarget | null> {
  const space = await prisma.space.findFirst({ where: { id: input.spaceId, userId }, select: projectSelect });
  if (!space) return null;
  if (!input.projectId) return { space, project: null };
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId, spaceId: space.id },
    select: projectSelect,
  });
  return project ? { space, project } : null;
}

type FolderOutcome = { ok: true; folderId: string } | { ok: false; reason: "drive_not_connected" | "drive_error" };

/**
 * Id thư mục đích (dự án nếu có, không gian nếu không). Luôn kiểm scope trước để phân biệt 403 / 502:
 * thiếu scope → `drive_not_connected`, không gọi Google (kể cả khi đã lưu id — kiểm / tạo bù thư mục
 * đều cần scope). Rồi luôn qua `ensure*` (T036): id đã lưu còn dùng được → trả nguyên; trong thùng
 * rác → khôi phục; đã mất → tạo bù. `ensure*` trả `null` → `drive_error`.
 */
async function resolveTargetFolder(userId: string, target: CreateTarget, deps: TargetFolderDeps): Promise<FolderOutcome> {
  if (!(await deps.hasDriveScope(userId))) return { ok: false, reason: "drive_not_connected" };
  const folderId = target.project
    ? await deps.ensureProjectFolderId(userId, { space: target.space, project: target.project }, FILES_LOG)
    : await deps.ensureSpaceFolderId(userId, target.space, FILES_LOG);
  return folderId ? { ok: true, folderId } : { ok: false, reason: "drive_error" };
}

/** Index chỉ gồm thư mục đích, để file mới luôn ánh xạ về đúng không gian / dự án vừa chọn. */
function targetIndex(target: CreateTarget, folderId: string) {
  const { space, project } = target;
  if (!project) return buildFolderIndex([{ ...space, driveFolderId: folderId, projects: [] }]);
  return buildFolderIndex([{ ...space, driveFolderId: null, projects: [{ ...project, driveFolderId: folderId }] }]);
}

/**
 * Tạo một Google Doc / Sheet / Slide trống trong thư mục Drive của dự án (nếu có `projectId`) hoặc
 * không gian, trả `DriveFileItem` cùng hình dạng `GET /api/files`. Thư mục đích luôn được kiểm qua
 * `ensure*`: trong thùng rác → khôi phục; chưa có / đã mất → tạo bù; không có thư mục đích dùng được
 * → `drive_error`, không tạo file ở chỗ khác. Lưu ý (kiểm tay T043): thư mục đích vừa được khôi phục
 * khi thư mục cha còn trong thùng rác nằm ở gốc "Drive của tôi" (ngoài "Taskeo"), file mới tạo vào
 * đó cũng vậy. Không ghi Activity.
 *
 * Phần Google chịu hạn tổng của route (`GOOGLE_ROUTE_DEADLINE_MS["POST /api/files"]`, qua
 * `withGoogleDeadline`): mỗi bước (kiểm thư mục không gian, tạo bù nó, kiểm thư mục dự án, tạo bù nó,
 * tạo file) còn hạn riêng ≤ 10 s nhưng cộng lại không vượt hạn tổng; hết hạn thì không lời gọi Google
 * mới nào bắt đầu → `drive_error`. Còn dưới `MIN_CREATE_FILE_BUDGET_MS` thì không gọi tạo file
 * → `drive_error`. Lời gọi tạo đang bay lúc hết hạn vẫn có thể xong phía Google, hoặc
 * file đã tạo nhưng không ánh xạ được (`drive_error`): để lại file mồ côi, thử lại sẽ tạo bản trùng.
 */
export async function createFile(
  userId: string,
  input: CreateFileInput,
  deps: CreateFileDeps = defaultCreateDeps,
): Promise<CreateFileResult> {
  const target = await loadCreateTarget(userId, input);
  if (!target) return { ok: false, reason: "not_found" };

  const folder = await resolveTargetFolder(userId, target, deps);
  if (!folder.ok) return folder;

  const remainingMs = remainingGoogleDeadlineMs();
  if (remainingMs !== undefined && remainingMs < MIN_CREATE_FILE_BUDGET_MS) {
    console.warn(`${FILES_LOG.prefix} Không còn đủ thời gian để tạo file`, {
      userId,
      spaceId: target.space.id,
      projectId: target.project?.id ?? null,
    });
    return { ok: false, reason: "drive_error" };
  }

  const result = await deps.createDriveFile(userId, {
    name: toDriveFileName(input.name),
    kind: input.kind,
    parentId: folder.folderId,
  });
  if (result.status === "not_connected") return { ok: false, reason: "drive_not_connected" };
  if (result.status === "error") return { ok: false, reason: "drive_error" };

  const file = toTargetItem(result.file, target, folder.folderId, deps.now);
  if (file) return { ok: true, file };
  logUnmapped("File Drive vừa tạo không ánh xạ được", userId, target);
  return { ok: false, reason: "drive_error" };
}

/**
 * File / lối tắt Drive vừa tạo trong `folderId` → `DriveFileItem` của đúng không gian / dự án đích.
 * Drive thiếu `modifiedTime` → `now()`; thiếu `parents` → thư mục đích. `null` khi không ánh xạ được.
 */
function toTargetItem(
  raw: RawDriveFile,
  target: CreateTarget,
  folderId: string,
  now: () => Date = () => new Date(),
): DriveFileItem | null {
  const filled = {
    ...raw,
    modifiedTime: raw.modifiedTime || now().toISOString(),
    parents: raw.parents?.length ? raw.parents : [folderId],
  };
  return toDriveFileItem(filled, targetIndex(target, folderId));
}

/** File đã nằm trên Drive nhưng không trả được: chỉ log id nội bộ, không tên file / URL. */
function logUnmapped(message: string, userId: string, target: CreateTarget): void {
  console.error(`${FILES_LOG.prefix} ${message}`, {
    userId,
    spaceId: target.space.id,
    projectId: target.project?.id ?? null,
  });
}

export type AttachFileResult =
  | { ok: true; file: DriveFileItem }
  | {
      ok: false;
      reason: "not_found" | "invalid_target" | "already_attached" | "drive_not_connected" | "drive_error";
    };

export interface AttachFileDeps extends TargetFolderDeps {
  attachShortcut: typeof attachDriveShortcut;
}

const defaultAttachDeps: AttachFileDeps = {
  ...defaultFolderDeps,
  // Import động: chỉ nạp module lối tắt khi thật sự gắn.
  attachShortcut: async (userId, input) => {
    const { attachDriveShortcut } = await import("./drive-shortcuts");
    return attachDriveShortcut(userId, input);
  },
};

/**
 * Gắn file Google Docs / Sheets / Slides có sẵn (`driveFileId` từ Google Picker) vào thư mục Drive
 * của dự án (nếu có `projectId`) hoặc không gian bằng một lối tắt, trả `DriveFileItem` (`shortcut:
 * true`) cùng hình dạng `GET /api/files`. Thư mục đích luôn được kiểm qua `ensure*` như `createFile`
 * (khôi phục / tạo bù); không được → `drive_error`, không gắn. Không ghi Activity.
 */
export async function attachFile(
  userId: string,
  input: AttachFileInput,
  deps: AttachFileDeps = defaultAttachDeps,
): Promise<AttachFileResult> {
  const target = await loadCreateTarget(userId, input);
  if (!target) return { ok: false, reason: "not_found" };

  const folder = await resolveTargetFolder(userId, target, deps);
  if (!folder.ok) return folder;

  const result = await deps.attachShortcut(userId, { targetId: input.driveFileId, parentId: folder.folderId });
  switch (result.status) {
    case "not_connected":
      return { ok: false, reason: "drive_not_connected" };
    case "error":
      return { ok: false, reason: "drive_error" };
    case "invalid_target":
    case "already_attached":
      return { ok: false, reason: result.status };
  }

  const file = toTargetItem(result.file, target, folder.folderId, deps.now);
  if (file) return { ok: true, file };
  logUnmapped("Lối tắt Drive vừa tạo không ánh xạ được", userId, target);
  return { ok: false, reason: "drive_error" };
}

export type UnlinkFileResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "drive_not_connected" | "drive_error" };

export interface UnlinkFileDeps {
  unlinkShortcut: typeof unlinkDriveShortcut;
}

const defaultUnlinkDeps: UnlinkFileDeps = {
  // Import động: chỉ nạp module lối tắt khi thật sự bỏ gắn.
  unlinkShortcut: async (userId, input) => {
    const { unlinkDriveShortcut } = await import("./drive-shortcuts");
    return unlinkDriveShortcut(userId, input);
  },
};

/**
 * Bỏ gắn (T035): chuyển lối tắt `fileId` vào thùng rác Drive. Lối tắt phải nằm trong một thư mục
 * không gian / dự án của chính user (như danh sách không lọc); user chưa có thư mục nào → `not_found`,
 * không gọi Google. Không phải lối tắt / đã gỡ / không thuộc thư mục của user → `not_found`.
 */
export async function unlinkFile(
  userId: string,
  fileId: string,
  deps: UnlinkFileDeps = defaultUnlinkDeps,
): Promise<UnlinkFileResult> {
  const allowedParentIds = new Set(buildFolderIndex(await loadAllFolders(userId)).keys());
  if (allowedParentIds.size === 0) return { ok: false, reason: "not_found" };

  const result = await deps.unlinkShortcut(userId, { fileId, allowedParentIds });
  switch (result.status) {
    case "ok":
      return { ok: true };
    case "not_found":
      return { ok: false, reason: "not_found" };
    case "not_connected":
      return { ok: false, reason: "drive_not_connected" };
    case "error":
      return { ok: false, reason: "drive_error" };
  }
}
