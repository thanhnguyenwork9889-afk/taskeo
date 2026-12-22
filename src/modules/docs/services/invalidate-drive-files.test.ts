import { hashKey, QueryClient, QueryObserver, type QueryKey } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidateDriveFileLists } from "./invalidate-drive-files";
import { DRIVE_FILES_QUERY_KEY, driveFilesQueryKey } from "@/shared/constants/query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "@/modules/search/services/search-query";

const DOCS_ALL = driveFilesQueryKey({ limit: 100 });
const DOCS_SPACE = driveFilesQueryKey({ spaceId: "s1", limit: 100 });
const REFRESHED: QueryKey[] = [DOCS_ALL, DOCS_SPACE, SEARCH_FILES_QUERY_KEY];
const UNTOUCHED: QueryKey[] = [SEARCH_TASKS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY];

function seededClient(): QueryClient {
  const client = new QueryClient();
  for (const key of [...REFRESHED, ...UNTOUCHED]) client.setQueryData(key, []);
  return client;
}

/** Promise đã settle chưa (resolve hay reject đều tính), đo sau khi xả hàng đợi microtask. */
async function isSettled(promise: Promise<unknown>): Promise<boolean> {
  let settled = false;
  const mark = () => {
    settled = true;
  };
  void promise.then(mark, mark);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return settled;
}

/** Hai khoá mà helper truyền cho `invalidateQueries` (tiền tố drive-files và khoá riêng của Ctrl+K). */
const DRIVE_PREFIX_HASH = hashKey(DRIVE_FILES_QUERY_KEY);
const SEARCH_FILES_HASH = hashKey(SEARCH_FILES_QUERY_KEY);

/** Mỗi khoá một cổng riêng, tạo sẵn để không ràng buộc helper gọi song song hay tuần tự. */
function gatedClient() {
  const client = seededClient();
  const releases = new Map<string, () => void>();
  const gates = new Map<string, Promise<void>>();
  for (const hash of [DRIVE_PREFIX_HASH, SEARCH_FILES_HASH]) {
    gates.set(hash, new Promise<void>((resolve) => releases.set(hash, resolve)));
  }
  const spy = vi.spyOn(client, "invalidateQueries").mockImplementation((filters) => {
    const gate = gates.get(hashKey(filters?.queryKey ?? []));
    if (!gate) throw new Error(`khoá lạ: ${JSON.stringify(filters?.queryKey)}`);
    return gate;
  });
  const release = (hash: string) => {
    const open = releases.get(hash);
    // Truyền nhầm hash thì ném, không im lặng bỏ qua (khi đó test chờ mãi hoặc xanh nhầm).
    if (!open) throw new Error(`không có cổng cho khoá ${hash}`);
    open();
  };
  return { client, spy, release };
}

describe("invalidateDriveFileLists (T037)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cổng thả (release) ném khi truyền hash không có cổng", () => {
    const { release } = gatedClient();
    expect(() => release("khoá-lạ")).toThrow("không có cổng cho khoá");
  });

  it("invalidate mọi danh sách drive-files và danh sách file của Ctrl+K, không đụng ba nguồn tìm kiếm khác", async () => {
    const client = seededClient();
    await invalidateDriveFileLists(client);
    for (const key of REFRESHED) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of UNTOUCHED) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it.each(REFRESHED)("GET gửi trước lượt ghi còn đang chạy (%j) → huỷ và tải lại, không dùng lại (T066)", async (...key) => {
    const client = new QueryClient();
    const releases: ((files: string[]) => void)[] = [];
    const queryFn = () => new Promise<string[]>((resolve) => releases.push(resolve));
    const observer = new QueryObserver(client, { queryKey: key, queryFn });
    const unsubscribe = observer.subscribe(() => undefined);
    expect(releases).toHaveLength(1);

    const pending = invalidateDriveFileLists(client);
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    releases[0]?.(["cũ"]);
    releases[1]?.(["mới"]);
    await pending;

    expect(client.getQueryData(key)).toEqual(["mới"]);
    unsubscribe();
  });

  it.each([
    ["drive-files trước, search/files sau", DRIVE_PREFIX_HASH, SEARCH_FILES_HASH],
    ["search/files trước, drive-files sau", SEARCH_FILES_HASH, DRIVE_PREFIX_HASH],
  ])("promise chỉ resolve sau khi mọi lượt invalidateQueries resolve (thả %s)", async (_label, first, second) => {
    const { client, spy, release } = gatedClient();

    const pending = invalidateDriveFileLists(client);
    expect(await isSettled(pending)).toBe(false);

    release(first);
    expect(await isSettled(pending)).toBe(false);

    release(second);
    expect(await isSettled(pending)).toBe(true);
    await expect(pending).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
