import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DriveFileItem } from "@/shared/types/types";
import { DRIVE_LIST_KEYS, isInvalidated, OTHER_SEARCH_KEYS, seedDriveListCache } from "@/test/drive-file-list-cache";
import { pickerHookShell } from "@/test/fake-picker";
import { CreateDocRequestError, type CreateFileBody } from "@/modules/docs/services/create-doc-api";
import type { PendingTab } from "@/modules/docs/services/pending-tab";
import { useCreateDocSubmit, type CreateFileMutation } from "./use-create-doc-submit";

// Luồng gửi của hộp thoại tạo tài liệu (T037 · P2): tạo thành công → làm mới mọi danh sách file Drive, kể cả
// `["search","files"]` của Ctrl+K; tạo lỗi → không làm mới gì. Mutation là object giả chỉ có `mutateAsync`;
// `window.open` trả tab giả. Tên `.hook.test.tsx` theo quy ước docs/07; đường lỗi dùng 401.

const BODY: CreateFileBody = { name: "Kế hoạch quý", kind: "doc", spaceId: "s1" };
const CREATED_FILE: DriveFileItem = {
  id: "file_0001",
  name: "Kế hoạch quý",
  kind: "doc",
  url: null,
  modifiedAt: "2026-12-01T09:00:00.000Z",
  spaceId: "s1",
  projectId: null,
  spaceName: "Marketing",
  projectName: null,
  shortcut: false,
};

function fakeTab(): PendingTab {
  return { opener: {}, location: { href: "" }, close: vi.fn() };
}

function setup(mutateAsync: (body: CreateFileBody) => Promise<DriveFileItem>) {
  const tab = fakeTab();
  vi.spyOn(window, "open").mockImplementation(() => tab as unknown as Window);
  const shell = pickerHookShell();
  seedDriveListCache(shell.queryClient);
  const mutation = { mutateAsync: vi.fn(mutateAsync) } as unknown as CreateFileMutation;
  const onDone = vi.fn();
  const hook = renderHook(() => useCreateDocSubmit({ mutation, onDone }), { wrapper: shell.wrapper });
  return { ...shell, ...hook, tab, onDone };
}

describe("useCreateDocSubmit (T037)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tạo thành công → drive-files và search/files bị invalidate, ba nguồn tìm kiếm khác không", async () => {
    const { result, queryClient } = setup(async () => CREATED_FILE);

    await act(() => result.current.submit(BODY));

    expect(result.current.error).toBeNull();
    expect(result.current.created).toEqual({ name: "Kế hoạch quý", url: null });
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it.each([
    ["quá hạn", 0, "timeout", "Tạo tài liệu quá lâu."],
    ["502", 502, "drive_error", "Google Drive đang lỗi hoặc phản hồi chậm."],
  ])("tạo %s → câu 'có thể đã được tạo' và làm mới mọi danh sách file", async (_label, status, code, start) => {
    const { result, queryClient, tab } = setup(async () => {
      throw new CreateDocRequestError("x", status, code);
    });

    await act(() => result.current.submit(BODY));

    expect(result.current.error?.startsWith(start)).toBe(true);
    expect(result.current.error).toContain("có thể đã được tạo");
    expect(tab.close).toHaveBeenCalled();
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it("tạo lỗi 401 → câu hết phiên, đóng tab chờ, không invalidate gì", async () => {
    const { result, queryClient, tab } = setup(async () => {
      throw new CreateDocRequestError("unauthorized", 401, "unauthorized");
    });
    // Spy không mock: nếu luồng lỗi lỡ gọi invalidate thì cache thật cũng bị đánh dấu.
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await act(() => result.current.submit(BODY));

    expect(result.current.error).toBe("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.");
    expect(tab.close).toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
    for (const key of [...DRIVE_LIST_KEYS, ...OTHER_SEARCH_KEYS]) expect(isInvalidated(queryClient, key)).toBe(false);
  });
});
