import "server-only";
import {
  buildFolderIndex,
  pickRawDriveFile,
  toDriveFileItem,
  type FolderOwner,
  type RawDriveFile,
} from "@/shared/utils/drive-files";
import type { DriveFileCount, DriveFileCounts } from "@/shared/types/types";
import { mapWithConcurrency } from "@/shared/utils/concurrency";
import { runWithDeadline } from "@/core/google/deadline";
import { classifyDriveError, driveErrorLogFields, isRequestAbortedError, isSilentDriveError } from "@/core/google/drive-errors";
import { DRIVE_TOTAL_TIMEOUT_MS, defaultDeps, type DriveProvisionDeps } from "@/core/google/drive-provision";
import { DRIVE_LIST_FIELDS } from "./google-drive-files";
import { loadAllFolders, parentBlocks, type FolderSpaceRows, type ParentBlock } from "./drive-files";

// Dùng lại `loadAllFolders` / `parentBlocks` của `drive-files.ts`.
// Phạm vi nạp như `drive-files.ts`: chỉ `GET /api/files/counts` import động sau khi đã có phiên.
// `files.list` gọi trực tiếp (không qua `listDriveFiles`) vì cần phân trang và giới hạn đồng thời.

/** Số `files.list` chạy cùng lúc. */
export const COUNT_CONCURRENCY = 5;
/** Số file mỗi trang (tối đa Drive cho phép). */
export const COUNT_PAGE_SIZE = 1000;
/** Số trang đọc tối đa cho mỗi `q`; còn trang nữa thì kết quả là `capped`. */
export const COUNT_MAX_PAGES = 2;
/** Số khối `q` (mỗi khối `DRIVE_PARENTS_PER_QUERY` thư mục) tối đa: 10 × 40 = 400 thư mục. */
export const COUNT_MAX_QUERIES = 10;

const LOG_MESSAGE = "[google/drive] Không đếm được file Drive";

export type CountFilesResult =
  | { ok: true; counts: DriveFileCounts }
  | { ok: false; reason: "drive_not_connected" | "drive_error" };

type Drive = Awaited<ReturnType<DriveProvisionDeps["getDrive"]>>;

/** Một khối `q` cùng thư mục cha của nó (để biết khối nào còn trang dư / lỗi thì không gian / dự án nào bị ảnh hưởng). */
type QueryBlock = ParentBlock;

type SpaceRows = FolderSpaceRows;

/** Đọc tối đa `COUNT_MAX_PAGES` trang của một `q`; `truncated` khi còn `nextPageToken` sau trang cuối. */
async function listBlock(
  drive: Drive,
  q: string,
  signal: AbortSignal,
): Promise<{ files: RawDriveFile[]; truncated: boolean }> {
  const files: RawDriveFile[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < COUNT_MAX_PAGES; page += 1) {
    signal.throwIfAborted();
    const res = await drive.files.list(
      { q, orderBy: "modifiedTime desc", pageSize: COUNT_PAGE_SIZE, fields: `nextPageToken,${DRIVE_LIST_FIELDS}`, spaces: "drive", pageToken },
      { signal },
    );
    files.push(...(res.data.files ?? []).map(pickRawDriveFile));
    pageToken = res.data.nextPageToken ?? undefined;
    if (!pageToken) return { files, truncated: false };
  }
  return { files, truncated: true };
}

interface Tally {
  spaces: Map<string, DriveFileCount>;
  projects: Map<string, DriveFileCount>;
}

/** Không gian nằm trọn trong phần đã truy vấn (mọi thư mục của nó thuộc khối đã chạy) → khởi tạo bộ đếm 0. */
function initTally(spaces: SpaceRows, queried: ReadonlySet<string>): Tally {
  const tally: Tally = { spaces: new Map(), projects: new Map() };
  for (const space of spaces) {
    const folders = [space.driveFolderId, ...space.projects.map((p) => p.driveFolderId)].filter(
      (id): id is string => id !== null && id.trim() !== "",
    );
    if (!folders.every((id) => queried.has(id))) continue;
    tally.spaces.set(space.id, { count: 0, capped: false });
    for (const project of space.projects) tally.projects.set(project.id, { count: 0, capped: false });
  }
  return tally;
}

function bump(map: Map<string, DriveFileCount>, id: string): void {
  const current = map.get(id);
  if (current) map.set(id, { ...current, count: current.count + 1 });
}

function markCapped(map: Map<string, DriveFileCount>, id: string): void {
  const current = map.get(id);
  if (current) map.set(id, { ...current, capped: true });
}

function toRecord(map: ReadonlyMap<string, DriveFileCount>): Record<string, DriveFileCount> {
  return Object.fromEntries(map);
}

function tallyFiles(tally: Tally, files: readonly RawDriveFile[], index: ReadonlyMap<string, FolderOwner>): void {
  const seen = new Set<string>();
  for (const file of files) {
    const item = toDriveFileItem(file, index);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    bump(tally.spaces, item.spaceId);
    if (item.projectId) bump(tally.projects, item.projectId);
  }
}

/** Mọi không gian / dự án có thư mục trong khối còn trang dư đều là `capped`. */
function tallyCapped(tally: Tally, block: QueryBlock, index: ReadonlyMap<string, FolderOwner>): void {
  for (const parentId of block.parentIds) {
    const owner = index.get(parentId);
    if (!owner) continue;
    markCapped(tally.spaces, owner.spaceId);
    if (owner.projectId) markCapped(tally.projects, owner.projectId);
  }
}

interface BlocksOutcome {
  files: RawDriveFile[];
  truncatedBlocks: QueryBlock[];
  /** Khối `files.list` lỗi riêng lẻ: thư mục của chúng không được đếm (không gian / dự án chứa chúng bị bỏ). */
  failedBlocks: QueryBlock[];
  /** Lý do khối lỗi đầu tiên, để log. */
  firstFailure?: unknown;
}

/**
 * Khối lỗi riêng lẻ không làm hỏng cả lượt: chỉ ném khi mọi khối lỗi, khi quá hạn tổng (signal đã
 * abort) hoặc khi một khối lỗi thuộc loại "chưa kết nối / thu hồi quyền" (cả lượt cùng hỏng).
 */
async function countBlocks(drive: Drive, blocks: readonly QueryBlock[], signal: AbortSignal): Promise<BlocksOutcome> {
  const results = await mapWithConcurrency(
    blocks,
    COUNT_CONCURRENCY,
    (block) => listBlock(drive, block.q, signal),
    signal,
  );
  const outcome: BlocksOutcome = { files: [], truncatedBlocks: [], failedBlocks: [] };
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      if (isSilentDriveError(classifyDriveError(result.reason).kind)) throw result.reason;
      outcome.failedBlocks.push(blocks[i]);
      outcome.firstFailure ??= result.reason;
      return;
    }
    outcome.files.push(...result.value.files);
    if (result.value.truncated) outcome.truncatedBlocks.push(blocks[i]);
  });
  if (outcome.failedBlocks.length === blocks.length || (outcome.failedBlocks.length > 0 && signal.aborted)) {
    throw outcome.firstFailure;
  }
  return outcome;
}

/**
 * Số file Google Docs / Sheets / Slides (kể cả lối tắt) của từng không gian / dự án, đếm bằng đúng
 * `toDriveFileItem` nên khớp danh sách `GET /api/files`: số của không gian gồm cả file trong dự án
 * của nó. Không kiểm file đích của lối tắt (chỉ đếm). Mỗi khối 40 thư mục một `q`, tối đa
 * `COUNT_MAX_QUERIES` khối, mỗi khối tối đa `COUNT_MAX_PAGES` trang; không gian không nằm trọn
 * trong phần đã truy vấn thành công (vượt số khối, hoặc khối của nó lỗi riêng lẻ) bị bỏ khỏi kết
 * quả, còn trang chưa đọc → `capped: true`. Chỉ khi mọi khối lỗi (hoặc chưa kết nối / thu hồi /
 * quá hạn tổng) mới trả lỗi. Client bỏ request → `drive_error`, không log.
 *
 * Không có thư mục nào → không gọi Google. Lỗi phân loại như `listDriveFiles`; không bao giờ ném
 * (ngoài lỗi Prisma, do route xử lý).
 */
export async function countDriveFiles(
  userId: string,
  deps: DriveProvisionDeps = defaultDeps,
): Promise<CountFilesResult> {
  const spaces = await loadAllFolders(userId);
  const index = buildFolderIndex(spaces);
  const blocks = parentBlocks(index).slice(0, COUNT_MAX_QUERIES);
  const queried = new Set(blocks.flatMap((block) => block.parentIds));
  let tally = initTally(spaces, queried);

  if (blocks.length > 0) {
    const outcome = await runWithDeadline(
      async (signal) => {
        if (!(await deps.hasDriveScope(userId))) return null;
        signal.throwIfAborted();
        const drive = await deps.getDrive(userId);
        signal.throwIfAborted();
        return countBlocks(drive, blocks, signal);
      },
      deps.totalTimeoutMs ?? DRIVE_TOTAL_TIMEOUT_MS,
      "Quá hạn đếm file Drive",
    );
    if (!outcome.ok) {
      if (isSilentDriveError(classifyDriveError(outcome.error).kind)) {
        return { ok: false, reason: "drive_not_connected" };
      }
      if (!isRequestAbortedError(outcome.error)) console.error(LOG_MESSAGE, { userId, ...driveErrorLogFields(outcome.error) });
      return { ok: false, reason: "drive_error" };
    }
    if (outcome.value === null) return { ok: false, reason: "drive_not_connected" };
    const { files, truncatedBlocks, failedBlocks, firstFailure } = outcome.value;
    if (failedBlocks.length > 0) {
      console.error(LOG_MESSAGE, { userId, failedBlocks: failedBlocks.length, ...driveErrorLogFields(firstFailure) });
      for (const block of failedBlocks) for (const id of block.parentIds) queried.delete(id);
      tally = initTally(spaces, queried);
    }
    tallyFiles(tally, files, index);
    for (const block of truncatedBlocks) tallyCapped(tally, block, index);
  }

  return { ok: true, counts: { spaces: toRecord(tally.spaces), projects: toRecord(tally.projects) } };
}
