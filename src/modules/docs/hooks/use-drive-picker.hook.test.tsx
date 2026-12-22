import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { CreateDocRequestError } from "@/modules/docs/services/create-doc-api";
import { PICKER_TOKEN_PATH } from "@/modules/docs/services/attach-doc-api";
import { PICKER_INVALID_MESSAGE } from "@/modules/docs/services/picker-state";
import { loadPickerScript, PickerLoadError } from "@/modules/docs/services/google-picker";
import { useDrivePicker, type PickedFile } from "./use-drive-picker";

// Phần Picker dùng chung (T033 · P1): pha `idle → loading → picking → attaching`, `submit` của nơi gọi,
// `onSuccess` chỉ khi còn mount, lỗi qua `errorMessage`. Hộp thoại gắn file kiểm phần nối với
// `/api/files/attach` ở `use-attach-doc.hook.test.tsx`; ở đây `submit` là spy, không gọi API nào.
// Đường lỗi chỉ dùng 401 / 403.

vi.mock("@/modules/docs/services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});

const PICKED: PickedFile = { type: "picked", id: "drivefile_0001", name: "Báo cáo", kind: "sheet" };

function setup() {
  const shell = pickerHookShell();
  const errorMessage = vi.fn((_error: unknown, fileName?: string) => (fileName ? `lỗi: ${fileName}` : "lỗi chung"));
  const hook = renderHook(() => useDrivePicker({ errorMessage }), { wrapper: shell.wrapper });
  return { ...hook, errorMessage };
}

type Hook = ReturnType<typeof setup>["result"];

async function choose(result: Hook, submit: (picked: PickedFile) => Promise<unknown>, onSuccess = vi.fn()) {
  act(() => result.current.choose(submit, onSuccess));
  await waitFor(() => expect(result.current.phase).toBe("picking"));
  return onSuccess;
}

beforeEach(() => {
  resetFakePicker();
  vi.stubGlobal("google", { picker: {} });
  stubRoutes({ [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY) });
});

describe("useDrivePicker", () => {
  it("chọn file → submit chạy ở pha attaching, xong gọi onSuccess(kết quả, file) và về idle", async () => {
    const pending = deferred<string>();
    const submit = vi.fn<(picked: PickedFile) => Promise<string>>(() => pending.promise);
    const { result } = setup();
    const onSuccess = await choose(result, submit);

    act(() => emitPickerResult(PICKED));
    expect(result.current.phase).toBe("attaching");
    expect(submit).toHaveBeenCalledExactlyOnceWith(PICKED);
    expect(fakePicker.disposers[0]).toHaveBeenCalled();

    await act(async () => pending.resolve("ok"));
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith("ok", PICKED);
    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBeNull();
  });

  it("submit ném lỗi → errorMessage(lỗi, tên file), không gọi onSuccess", async () => {
    const failure = new CreateDocRequestError("x", 403);
    const { result, errorMessage } = setup();
    const onSuccess = await choose(result, () => Promise.reject(failure));

    await act(async () => emitPickerResult(PICKED));

    expect(errorMessage).toHaveBeenCalledWith(failure, "Báo cáo");
    expect(result.current.error).toBe("lỗi: Báo cáo");
    expect(result.current.phase).toBe("idle");
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("onError nhận lỗi (có tên file khi lỗi lúc gửi, không có khi lỗi mở Picker); errorMessage không phải chỗ có tác dụng phụ (T079 R8)", async () => {
    const shell = pickerHookShell();
    const onError = vi.fn();
    const hook = renderHook(() => useDrivePicker({ errorMessage: () => "lỗi", onError }), { wrapper: shell.wrapper });
    const failure = new CreateDocRequestError("x", 403);
    await choose(hook.result, () => Promise.reject(failure));
    await act(async () => emitPickerResult(PICKED));
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure, "Báo cáo");

    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(401) });
    act(() => hook.result.current.choose(vi.fn(), vi.fn()));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ status: 401 }));
  });

  it("lấy token 401 → errorMessage(lỗi) không kèm tên file", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(401) });
    const { result, errorMessage } = setup();

    act(() => result.current.choose(vi.fn(), vi.fn()));
    await waitFor(() => expect(result.current.error).toBe("lỗi chung"));

    expect(errorMessage).toHaveBeenCalledWith(expect.objectContaining({ status: 401 }));
    expect(result.current.phase).toBe("idle");
  });

  it("token không nằm lại trong cache sau khi lấy xong (thành công và lỗi)", async () => {
    const shell = pickerHookShell();
    const hook = renderHook(() => useDrivePicker({ errorMessage: () => "lỗi chung" }), { wrapper: shell.wrapper });
    // `gcTime: 0` cũng dọn query nhưng chậm một tick; hợp đồng là xoá ngay khi xong → kiểm `removeQueries`.
    const removeSpy = vi.spyOn(shell.queryClient, "removeQueries");
    const removedPickerToken = () =>
      removeSpy.mock.calls.filter(([filters]) => (filters?.queryKey as unknown[] | undefined)?.[0] === "picker-token").length;
    const pickerTokenQueries = () => shell.queryClient.getQueryCache().findAll({ queryKey: ["picker-token"] });

    act(() => hook.result.current.choose(vi.fn(), vi.fn()));
    await waitFor(() => expect(hook.result.current.phase).toBe("picking"));
    expect(pickerTokenQueries()).toHaveLength(0);
    expect(removedPickerToken()).toBe(1);
    act(() => emitPickerResult({ type: "cancel" }));

    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403) });
    act(() => hook.result.current.choose(vi.fn(), vi.fn()));
    await waitFor(() => expect(hook.result.current.error).toBe("lỗi chung"));
    expect(pickerTokenQueries()).toHaveLength(0);
    expect(removedPickerToken()).toBe(2);
  });

  it("abort rồi mở lại ngay (lượt 1 chưa kết thúc) → lượt 2 thành công, không AbortError", async () => {
    const first = deferred<Response>();
    let calls = 0;
    stubRoutes({ [PICKER_TOKEN_PATH]: () => (++calls === 1 ? first.promise : jsonResponse(PICKER_TOKEN_BODY)) });
    const { result, errorMessage } = setup();

    act(() => result.current.choose(vi.fn(), vi.fn()));
    act(() => result.current.cancel());
    act(() => result.current.choose(vi.fn(), vi.fn()));
    await waitFor(() => expect(result.current.phase).toBe("picking"));
    await act(async () => first.resolve(jsonResponse(PICKER_TOKEN_BODY)));

    expect(errorMessage).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.phase).toBe("picking");
  });

  it("nạp script lỗi sau khi token đã về → lỗi hiện ra, cache picker-token vẫn rỗng", async () => {
    const shell = pickerHookShell();
    const hook = renderHook(() => useDrivePicker({ errorMessage: () => "lỗi chung" }), { wrapper: shell.wrapper });
    let failScript: (error: Error) => void = () => undefined;
    vi.mocked(loadPickerScript).mockImplementationOnce(
      () => new Promise<void>((_resolve, reject) => (failScript = reject)),
    );
    const removeSpy = vi.spyOn(shell.queryClient, "removeQueries");

    act(() => hook.result.current.choose(vi.fn(), vi.fn()));
    // Token đã về (query đã xong) rồi script mới lỗi.
    await waitFor(() => expect(removeSpy).toHaveBeenCalledTimes(1));
    await act(async () => failScript(new PickerLoadError()));
    await waitFor(() => expect(hook.result.current.error).toBe("lỗi chung"));

    expect(shell.queryClient.getQueryCache().findAll({ queryKey: ["picker-token"] })).toHaveLength(0);
  });

  it("Picker hủy → không submit, về idle", async () => {
    const submit = vi.fn(async () => "ok");
    const { result } = setup();
    await choose(result, submit);

    act(() => emitPickerResult({ type: "cancel" }));

    expect(submit).not.toHaveBeenCalled();
    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBeNull();
  });

  it("Picker trả sai loại → PICKER_INVALID_MESSAGE, không submit", async () => {
    const submit = vi.fn(async () => "ok");
    const { result } = setup();
    await choose(result, submit);

    act(() => emitPickerResult({ type: "invalid" }));

    expect(submit).not.toHaveBeenCalled();
    expect(result.current.error).toBe(PICKER_INVALID_MESSAGE);
  });

  it("cancel() lúc đang nạp → token đến sau bị bỏ, không mở Picker", async () => {
    const token = deferred<Response>();
    stubRoutes({ [PICKER_TOKEN_PATH]: () => token.promise });
    const { result } = setup();

    act(() => result.current.choose(vi.fn(), vi.fn()));
    act(() => result.current.cancel());
    await act(async () => token.resolve(jsonResponse(PICKER_TOKEN_BODY)));

    expect(fakePicker.onResult).toBeNull();
    expect(result.current.phase).toBe("idle");
  });

  it("unmount lúc submit chạy → submit vẫn chạy hết, onSuccess không được gọi", async () => {
    const pending = deferred<string>();
    const { result, unmount } = setup();
    const onSuccess = await choose(result, () => pending.promise);

    act(() => emitPickerResult(PICKED));
    unmount();
    await act(async () => pending.resolve("ok"));

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("unmount khi Picker mở → dispose", async () => {
    const { result, unmount } = setup();
    await choose(result, vi.fn());

    unmount();

    expect(fakePicker.disposers[0]).toHaveBeenCalled();
  });

  it("bấm hai lần cùng tick → một lượt", async () => {
    const fetchSpy = stubRoutes({ [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY) });
    const { result } = setup();

    act(() => {
      result.current.choose(vi.fn(), vi.fn());
      result.current.choose(vi.fn(), vi.fn());
    });
    await waitFor(() => expect(result.current.phase).toBe("picking"));

    expect(callsTo(fetchSpy, PICKER_TOKEN_PATH)).toHaveLength(1);
  });

  it("submit xong → lượt sau mở được, dùng submit mới", async () => {
    const first = vi.fn(async () => "1");
    const second = vi.fn(async () => "2");
    const { result } = setup();
    const onSuccess = await choose(result, first);
    await act(async () => emitPickerResult(PICKED));
    expect(onSuccess).toHaveBeenCalledTimes(1);

    await choose(result, second);
    await act(async () => emitPickerResult(PICKED));

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
