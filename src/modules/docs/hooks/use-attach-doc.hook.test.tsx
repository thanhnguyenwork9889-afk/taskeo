import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import {
  callsTo,
  deferred,
  emitPickerResult,
  errorResponse,
  fakePicker,
  jsonResponse,
  pickerHookShell,
  PICKER_TOKEN_BODY,
  resetFakePicker,
  stubRoutes,
} from "@/test/fake-picker";
import { DRIVE_LIST_KEYS, isInvalidated, OTHER_SEARCH_KEYS, seedDriveListCache } from "@/test/drive-file-list-cache";
import { ATTACH_FILE_PATH, PICKER_TOKEN_PATH } from "@/modules/docs/services/attach-doc-api";
import { PICKER_INVALID_MESSAGE } from "@/modules/docs/services/attach-doc-state";
import { SEARCH_FILES_QUERY_KEY } from "@/modules/search/services/search-query";
import { useAttachDoc, type AttachTarget } from "./use-attach-doc";

// Test giữ hành vi của `useAttachDoc` (T033 · P1): viết và chạy xanh **trên code cũ** trước khi tách phần
// Picker sang `use-drive-picker.ts`, để lần tách không có gì đổi mà không ai thấy. Picker là bản giả
// (`@/test/fake-picker`): test tự bắn kết quả đã parse; `fetch` giả trả token và kết quả gắn.
// Đường lỗi chỉ dùng 401 / 403 (docs/07, "Hai tầng test").

vi.mock("@/modules/docs/services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});

const TARGET: AttachTarget = { spaceId: "s1", projectId: "p1" };
const PICKED = { type: "picked", id: "drivefile_0001", name: "Kế hoạch quý", kind: "doc" } as const;
const ATTACHED_FILE = {
  id: "shortcut_0001",
  name: "Kế hoạch quý",
  kind: "doc",
  url: null,
  modifiedAt: "2026-12-01T09:00:00.000Z",
  spaceId: "s1",
  projectId: "p1",
  spaceName: "Marketing",
  projectName: "Ra mắt",
  shortcut: true,
};
const NOT_CONNECTED_MESSAGE = "Taskeo chưa có quyền với Google Drive. Hãy kết nối lại Google Drive rồi thử lại.";

function okRoutes() {
  return stubRoutes({
    [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY),
    [ATTACH_FILE_PATH]: () => jsonResponse({ data: { file: ATTACHED_FILE } }, 201),
  });
}

function setup() {
  const shell = pickerHookShell();
  seedDriveListCache(shell.queryClient);
  const invalidate = vi.spyOn(shell.queryClient, "invalidateQueries");
  const onDone = vi.fn();
  const hook = renderHook(() => useAttachDoc({ onDone }), { wrapper: shell.wrapper });
  return { ...shell, ...hook, invalidate, onDone };
}

/** Bấm chọn và chờ Picker mở (`picking`). */
async function openPicker(result: ReturnType<typeof setup>["result"]) {
  act(() => result.current.choose(TARGET));
  await waitFor(() => expect(result.current.phase).toBe("picking"));
}

/** Phản hồi không bao giờ đến; chỉ kết thúc khi signal abort (như trình duyệt). */
function hang(init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
}

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  resetFakePicker();
  vi.stubGlobal("google", { picker: {} });
});

describe("useAttachDoc", () => {
  it("chọn được file → đúng một POST /api/files/attach, làm mới drive-files + search/files, báo và gọi onDone", async () => {
    const fetchSpy = okRoutes();
    const { result, invalidate, notify, onDone, queryClient } = setup();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));

    const posts = callsTo(fetchSpy, ATTACH_FILE_PATH);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.method).toBe("POST");
    expect(JSON.parse(String(posts[0]?.body))).toEqual({ driveFileId: PICKED.id, spaceId: "s1", projectId: "p1" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["drive-files"] });
    // T037: danh sách Tài liệu của Ctrl+K (khoá riêng) cũng được làm mới; ba nguồn tìm kiếm khác thì không.
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
    expect(notify).toHaveBeenCalledWith("Đã gắn “Kế hoạch quý”");
    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(fakePicker.disposers[0]).toHaveBeenCalled();
  });

  it("Picker hủy → không gửi gì, về idle không lỗi", async () => {
    const fetchSpy = okRoutes();
    const { result, onDone } = setup();

    await openPicker(result);
    act(() => emitPickerResult({ type: "cancel" }));

    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(callsTo(fetchSpy, ATTACH_FILE_PATH)).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("Picker trả file sai loại → PICKER_INVALID_MESSAGE, không gửi", async () => {
    const fetchSpy = okRoutes();
    const { result } = setup();

    await openPicker(result);
    act(() => emitPickerResult({ type: "invalid" }));

    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBe(PICKER_INVALID_MESSAGE);
    expect(callsTo(fetchSpy, ATTACH_FILE_PATH)).toHaveLength(0);
  });

  it("Picker báo `ignore` (loaded) → vẫn đang chọn", async () => {
    okRoutes();
    const { result } = setup();

    await openPicker(result);
    act(() => emitPickerResult({ type: "ignore" }));

    expect(result.current.phase).toBe("picking");
  });

  it("lấy token 403 → câu lỗi tiếng Việt, không mở Picker", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403, "drive_not_connected") });
    const { result } = setup();

    act(() => result.current.choose(TARGET));
    await waitFor(() => expect(result.current.error).toBe(NOT_CONNECTED_MESSAGE));

    expect(result.current.phase).toBe("idle");
    expect(fakePicker.onResult).toBeNull();
  });

  it("gắn trả 401 → câu hết phiên, không báo thành công, bấm lại được", async () => {
    const fetchSpy = stubRoutes({
      [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY),
      [ATTACH_FILE_PATH]: () => errorResponse(401, "unauthorized"),
    });
    const { result, notify, onDone } = setup();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(result.current.error).toBe("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại."));

    expect(result.current.phase).toBe("idle");
    expect(notify).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    await openPicker(result);
    expect(callsTo(fetchSpy, PICKER_TOKEN_PATH)).toHaveLength(2);
  });

  it("gắn quá hạn → câu 'có thể đã được gắn' và làm mới mọi danh sách file", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubRoutes({
      [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY),
      [ATTACH_FILE_PATH]: (_url, init) => hang(init),
    });
    const { result, queryClient, onDone } = setup();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await act(() => vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/files/attach"]));

    expect(result.current.error).toContain("có thể đã được gắn");
    expect(result.current.phase).toBe("idle");
    expect(onDone).not.toHaveBeenCalled();
    for (const key of DRIVE_LIST_KEYS) expect(isInvalidated(queryClient, key)).toBe(true);
    for (const key of OTHER_SEARCH_KEYS) expect(isInvalidated(queryClient, key)).toBe(false);
  });

  it("lấy token quá hạn → nói chưa gắn gì, không làm mới danh sách, không mở Picker", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubRoutes({ [PICKER_TOKEN_PATH]: (_url, init) => hang(init) });
    const { result, invalidate } = setup();

    act(() => result.current.choose(TARGET));
    await act(() => vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/drive/picker-token"]));

    expect(result.current.error).toContain("Chưa có tài liệu nào được gắn");
    expect(result.current.phase).toBe("idle");
    expect(invalidate).not.toHaveBeenCalled();
    expect(fakePicker.onResult).toBeNull();
  });

  it("cancel() lúc đang nạp → về idle, token đến sau bị bỏ, không mở Picker", async () => {
    const token = deferred<Response>();
    stubRoutes({ [PICKER_TOKEN_PATH]: () => token.promise });
    const { result } = setup();

    act(() => result.current.choose(TARGET));
    expect(result.current.phase).toBe("loading");
    act(() => result.current.cancel());
    expect(result.current.phase).toBe("idle");

    await act(async () => token.resolve(jsonResponse(PICKER_TOKEN_BODY)));

    expect(fakePicker.onResult).toBeNull();
    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBeNull();
  });

  it("cancel() khi Picker đang mở → không làm gì (chỉ hủy được pha loading)", async () => {
    okRoutes();
    const { result } = setup();

    await openPicker(result);
    act(() => result.current.cancel());

    expect(result.current.phase).toBe("picking");
  });

  it("unmount lúc đang nạp → abort fetch token", async () => {
    let tokenSignal: AbortSignal | null = null;
    stubRoutes({
      [PICKER_TOKEN_PATH]: (_url, init) => {
        tokenSignal = init?.signal ?? null;
        return new Promise<Response>(() => {});
      },
    });
    const { result, unmount } = setup();

    act(() => result.current.choose(TARGET));
    await waitFor(() => expect(tokenSignal).not.toBeNull());
    unmount();

    expect(tokenSignal!.aborted).toBe(true);
  });

  it("unmount khi Picker đang mở → dispose Picker", async () => {
    okRoutes();
    const { result, unmount } = setup();

    await openPicker(result);
    unmount();

    expect(fakePicker.disposers[0]).toHaveBeenCalled();
  });

  it("unmount lúc đang gắn → vẫn làm mới drive-files + search/files, không báo, không onDone", async () => {
    const attach = deferred<Response>();
    stubRoutes({
      [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY),
      [ATTACH_FILE_PATH]: () => attach.promise,
    });
    const { result, unmount, invalidate, notify, onDone, queryClient } = setup();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    expect(result.current.phase).toBe("attaching");
    unmount();
    await act(async () => attach.resolve(jsonResponse({ data: { file: ATTACHED_FILE } }, 201)));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["drive-files"] }));
    expect(isInvalidated(queryClient, SEARCH_FILES_QUERY_KEY)).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("bấm hai lần cùng tick → chỉ một lượt lấy token / mở Picker", async () => {
    const fetchSpy = okRoutes();
    const { result } = setup();

    act(() => {
      result.current.choose(TARGET);
      result.current.choose(TARGET);
    });
    await waitFor(() => expect(result.current.phase).toBe("picking"));

    expect(callsTo(fetchSpy, PICKER_TOKEN_PATH)).toHaveLength(1);
    expect(fakePicker.disposers).toHaveLength(1);
  });

  it("gắn xong → bấm lại mở được lượt mới", async () => {
    const fetchSpy = okRoutes();
    const { result, onDone } = setup();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    await openPicker(result);

    expect(callsTo(fetchSpy, PICKER_TOKEN_PATH)).toHaveLength(2);
  });
});
