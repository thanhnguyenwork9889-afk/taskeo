import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidateDriveFileLists } from "./invalidate-drive-files";
import { driveFilesQueryKey } from "./query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "./search-query";

const DOCS_ALL = driveFilesQueryKey({ limit: 100 });
const DOCS_SPACE = driveFilesQueryKey({ spaceId: "s1", limit: 100 });
const REFRESHED: QueryKey[] = [DOCS_ALL, DOCS_SPACE, SEARCH_FILES_QUERY_KEY];
const UNTOUCHED: QueryKey[] = [SEARCH_TASKS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY];

function seededClient(): QueryClient {
  const client = new QueryClient();
  for (const key of [...REFRESHED, ...UNTOUCHED]) client.setQueryData(key, []);
  return client;
}

/** Promise đã settle chưa, đo sau khi xả hàng đợi microtask. */
async function isSettled(promise: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void promise.then(() => {
    settled = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return settled;
}

describe("invalidateDriveFileLists (T037)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("invalidate mọi danh sách drive-files và danh sách file của Ctrl+K, không đụng ba nguồn tìm kiếm khác", async () => {
    const client = seededClient();
    await invalidateDriveFileLists(client);
    for (const key of REFRESHED) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of UNTOUCHED) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it("promise chỉ resolve sau khi mọi lượt invalidateQueries resolve", async () => {
    const client = seededClient();
    let release: () => void = () => undefined;
    const deferred = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi.spyOn(client, "invalidateQueries").mockReturnValue(deferred);

    const pending = invalidateDriveFileLists(client);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(await isSettled(pending)).toBe(false);

    release();
    expect(await isSettled(pending)).toBe(true);
    await expect(pending).resolves.toBeUndefined();
  });
});
