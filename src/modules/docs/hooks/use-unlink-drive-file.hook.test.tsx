import { act, renderHook, waitFor } from "@testing-library/react";
import { hashKey, type InvalidateOptions, type InvalidateQueryFilters, type QueryKey } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { DRIVE_FILES_QUERY_KEY } from "@/shared/constants/query-keys";
import { SEARCH_FILES_QUERY_KEY } from "@/modules/search/services/search-query";
import { DRIVE_LIST_KEYS, isInvalidated, OTHER_SEARCH_KEYS, seedDriveListCache } from "@/test/drive-file-list-cache";
import { deferred, errorResponse, jsonResponse, pickerHookShell, stubRoutes, type FetchHandler } from "@/test/fake-picker";
import { UNLINK_ERROR_MESSAGES } from "@/modules/docs/services/unlink-drive-file-state";
import { useUnlinkDriveFile } from "./use-unlink-drive-file";

// Bỏ gắn lối tắt (T037 · P2): thành công, hoặc 404 (lỗi thuộc `unlinkErrorRefreshesList`) → làm mới mọi
// danh sách file Drive kể cả `["search","files"]` của Ctrl+K; nút giữ khoá (`pendingIds`) tới khi lượt làm
// mới xong. 404 dùng được ở đây dù docs/07 chỉ cho 401 / 403: mutation không retry (chỉ query mới retry).

const FILE = { id: "shortcut_0001", name: "Kế hoạch quý" };
const FILE_PATH = `/api/files/${FILE.id}`;

function setup(handler: FetchHandler) {
  stubRoutes({ [FILE_PATH]: handler });
  const shell = pickerHookShell();
  seedDriveListCache(shell.queryClient);
  const hook = renderHook(() => useUnlinkDriveFile(), { wrapper: shell.wrapper });
  return { ...shell, ...hook };
}

const ok = () => jsonResponse({ data: { id: FILE.id } });
const gone = () => jsonResponse({ error: { message: "không còn", code: "not_found" } }, 404);

describe("useUnlinkDriveFile (T037)", () => {
  it("bỏ gắn thành công → drive-files và search/files bị invalidate, ba nguồn tìm kiếm khác không", async () => {
    const { result, queryClient, notify } = setup(ok);

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));

    expect(notify).toHaveBeenCalledTimes(1);
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it("404 (đã gỡ ở nơi khác) → báo đã bỏ gắn trước đó và vẫn làm mới cả search/files", async () => {
    const { result, queryClient, notify } = setup(gone);

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(UNLINK_ERROR_MESSAGES.notFound));
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));

    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it("quá hạn → báo có thể đã bỏ gắn và làm mới mọi danh sách file", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, queryClient, notify } = setup(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        }),
    );

    act(() => result.current.unlink(FILE));
    await act(() => vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["DELETE /api/files/[id]"]));

    await waitFor(() => expect(result.current.pendingIds).toEqual([]));
    expect(notify).toHaveBeenCalledWith(UNLINK_ERROR_MESSAGES.timeout);
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
    vi.useRealTimers();
  });

  it("502 → báo có thể đã bỏ gắn và làm mới mọi danh sách file (T066)", async () => {
    const { result, queryClient, notify } = setup(() => jsonResponse({ error: { message: "Google lỗi", code: "drive_error" } }, 502));

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(UNLINK_ERROR_MESSAGES.upstream));
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));

    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it("lỗi 401 (không thuộc danh sách làm mới) → không invalidate gì", async () => {
    const { result, queryClient, notify } = setup(() => errorResponse(401, "unauthorized"));

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(UNLINK_ERROR_MESSAGES.unauthorized));
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));

    for (const key of [...DRIVE_LIST_KEYS, ...OTHER_SEARCH_KEYS]) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  // Chặn từng khoá một (so đúng hash khoá helper truyền — tiền tố `["drive-files"]` và `["search","files"]`):
  // bản chỉ chờ một trong hai lượt làm mới sẽ hết pending sớm ở biến thể chặn khoá còn lại.
  it.each<[string, string, FetchHandler, QueryKey]>([
    ["thành công", "drive-files", ok, DRIVE_FILES_QUERY_KEY],
    ["thành công", "search/files", ok, SEARCH_FILES_QUERY_KEY],
    ["404", "drive-files", gone, DRIVE_FILES_QUERY_KEY],
    ["404", "search/files", gone, SEARCH_FILES_QUERY_KEY],
  ])("%s → pendingIds giữ id tới khi lượt làm mới %s resolve", async (_label, _keyLabel, handler, blockedKey) => {
    const { result, queryClient, notify } = setup(handler);
    const gate = deferred<void>();
    let blockedReached = false;
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = async (filters?: InvalidateQueryFilters, options?: InvalidateOptions) => {
      await original(filters, options);
      if (hashKey(filters?.queryKey ?? []) !== hashKey(blockedKey)) return;
      blockedReached = true;
      await gate.promise;
    };

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    // Chỉ chờ lượt bị chặn tới cổng — không đòi khoá kia xong trước, để không ràng buộc gọi song song.
    await waitFor(() => expect(blockedReached).toBe(true));
    // Một nhịp macrotask: notifyManager của TanStack báo thay đổi `useMutationState` qua `setTimeout(0)`,
    // nên mutation không chờ lượt bị chặn sẽ kịp hết pending và lộ ra ở dòng dưới (xả microtask là không đủ).
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(result.current.pendingIds).toEqual([FILE.id]);

    await act(async () => gate.resolve());
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));
  });
});
