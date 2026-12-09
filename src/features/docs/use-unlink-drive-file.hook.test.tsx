import { act, renderHook, waitFor } from "@testing-library/react";
import type { InvalidateOptions, InvalidateQueryFilters } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { SEARCH_FILES_QUERY_KEY } from "@/components/layout/search-query";
import { DRIVE_LIST_KEYS, isInvalidated, OTHER_SEARCH_KEYS, seedDriveListCache } from "@/test/drive-file-list-cache";
import { deferred, errorResponse, jsonResponse, pickerHookShell, stubRoutes, type FetchHandler } from "@/test/fake-picker";
import { UNLINK_ERROR_MESSAGES } from "./unlink-drive-file-state";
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

  it("lỗi 401 (không thuộc danh sách làm mới) → không invalidate gì", async () => {
    const { result, queryClient, notify } = setup(() => errorResponse(401, "unauthorized"));

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(UNLINK_ERROR_MESSAGES.unauthorized));
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));

    for (const key of [...DRIVE_LIST_KEYS, ...OTHER_SEARCH_KEYS]) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it.each([
    ["thành công", ok],
    ["404", gone],
  ])("%s → pendingIds giữ id tới khi lượt làm mới search/files resolve", async (_label, handler) => {
    const { result, queryClient, notify } = setup(handler);
    const gate = deferred<void>();
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = async (filters?: InvalidateQueryFilters, options?: InvalidateOptions) => {
      await original(filters, options);
      if (filters?.queryKey?.[0] === SEARCH_FILES_QUERY_KEY[0]) await gate.promise;
    };

    act(() => result.current.unlink(FILE));
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(isInvalidated(queryClient, SEARCH_FILES_QUERY_KEY)).toBe(true));
    // Đợi thêm một vòng để mutation (nếu không chờ) kịp hết pending.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(result.current.pendingIds).toEqual([FILE.id]);

    await act(async () => gate.resolve());
    await waitFor(() => expect(result.current.pendingIds).toEqual([]));
  });
});
