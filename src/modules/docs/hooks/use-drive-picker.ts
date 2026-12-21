"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { fetchPickerToken } from "../services/attach-doc-api";
import { PICKER_INVALID_MESSAGE, type AttachPhase } from "../services/picker-state";
import {
  buildPickerOptions,
  loadPickerScript,
  openPicker,
  PickerLoadError,
  type GapiLike,
  type PickerHandle,
  type PickerNamespace,
  type PickerResult,
} from "../services/google-picker";

// Luồng "Chọn từ Google Drive" dùng chung (tách từ `use-attach-doc.ts` ở T033): nạp script + lấy token song
// song (pha `loading`, hủy được), mở Picker (`picking`), chạy `submit(picked)` của nơi gọi (`attaching`).
// Nơi gọi quyết định gửi file đi đâu (`POST /api/files/attach`, `POST /api/tasks/[id]/files`, …) và câu lỗi.

/** Kiểu tối thiểu của `window.gapi` / `window.google` do `api.js` gắn; khai báo cục bộ, không thêm @types. */
type PickerWindow = Window & { gapi?: GapiLike; google?: { picker?: PickerNamespace } };

function pickerWindow(): PickerWindow {
  return window as PickerWindow;
}

/** File Picker trả về hợp lệ (Docs / Sheets / Slides). */
export type PickedFile = Extract<PickerResult, { type: "picked" }>;

/** Pha của luồng chọn: cùng tập với hộp thoại gắn file (`AttachPhase`). */
export type DrivePickerPhase = AttachPhase;

/** Nguồn lấy token: query client + key của lượt này. */
interface TokenSource {
  queryClient: QueryClient;
  /** Key riêng cho từng lượt (có bộ đếm): `fetchQuery` khử trùng theo key nên lượt sau không được nhận promise lượt trước. */
  queryKey: readonly unknown[];
}

/**
 * Token đi qua query cache để `RevokedGrantNotice` (nghe cache) thấy lỗi 403 `drive_not_connected` như mọi
 * query khác. Không giữ token: `gcTime: 0` + xoá query ngay khi xong. Key riêng, không dưới `drive-files`.
 * CẤM persister / devtools giữ lại key `picker-token` (repo hiện không có persister; nếu thêm, phải loại key này
 * khỏi `shouldDehydrateQuery`): giá trị là access token ngắn hạn.
 */
async function fetchTokenViaCache({ queryClient, queryKey }: TokenSource, signal: AbortSignal) {
  try {
    return await queryClient.fetchQuery({
      queryKey,
      queryFn: () => fetchPickerToken(signal),
      retry: false,
      staleTime: 0,
      gcTime: 0,
    });
  } finally {
    queryClient.removeQueries({ queryKey, exact: true });
  }
}

/**
 * Nạp script + lấy token song song rồi mở Picker. Lượt đã bị hủy (`signal` abort) hoặc đã unmount khi xong phần
 * chờ → không mở, trả `null`. Token có hạn chờ phía client (`fetchPickerToken`).
 */
async function launchPicker(
  tokenSource: TokenSource,
  signal: AbortSignal,
  isMounted: () => boolean,
  onResult: (result: PickerResult) => void,
): Promise<PickerHandle | null> {
  const [, token] = await Promise.all([
    loadPickerScript<HTMLScriptElement>({ doc: document, getGapi: () => pickerWindow().gapi }),
    fetchTokenViaCache(tokenSource, signal),
  ]);
  if (signal.aborted || !isMounted()) return null;
  const ns = pickerWindow().google?.picker;
  if (!ns) throw new PickerLoadError();
  return openPicker(ns, buildPickerOptions(token), onResult);
}

/**
 * Ref cho một lượt chọn: còn mount không, Picker đang mở, fetch token đang chạy. Unmount → `dispose()`
 * Picker, abort fetch; callback đến muộn tự bỏ qua qua `isMounted()`.
 */
function usePickerSession() {
  const mounted = useRef(false);
  const running = useRef(false);
  const picker = useRef<PickerHandle | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
      picker.current?.dispose();
      picker.current = null;
    };
  }, []);

  const closePicker = () => {
    picker.current?.dispose();
    picker.current = null;
  };
  return {
    isMounted: () => mounted.current,
    /** Bắt đầu lượt mới; đang có lượt khác → `null` (chặn bấm hai lần trước khi state kịp đổi). */
    begin(): AbortSignal | null {
      if (running.current) return null;
      running.current = true;
      abort.current = new AbortController();
      return abort.current.signal;
    },
    /** Giữ Picker vừa mở; đã unmount thì đóng ngay. */
    adopt(handle: PickerHandle) {
      if (mounted.current) picker.current = handle;
      else handle.dispose();
    },
    closePicker,
    /** Kết thúc lượt: đóng Picker, abort fetch token còn bay (kết quả nạp đến sau bị bỏ qua). */
    end() {
      closePicker();
      abort.current?.abort();
      abort.current = null;
      running.current = false;
    },
  };
}

export interface UseDrivePickerOptions {
  /** Câu tiếng Việt cho lỗi lấy token / nạp Picker (`fileName` thiếu) và lỗi `submit` (`fileName` = file đã chọn). */
  errorMessage: (error: unknown, fileName?: string) => string;
  /**
   * Tác dụng phụ khi lượt lỗi (vd. `router.refresh()` khi quyền bị thu hồi); tách khỏi `errorMessage` để hàm tạo
   * câu thuần. Lỗi lúc gửi file đã chọn chạy cả khi đã unmount (yêu cầu đã đi); lỗi lấy token / nạp Picker của
   * lượt đã hủy thì bỏ qua.
   */
  onError?: (error: unknown, fileName?: string) => void;
}

/** Gửi file đã chọn; chạy trong pha `attaching`, ném lỗi → hiện `errorMessage(lỗi, picked.name)`. */
export type DrivePickerSubmit<T> = (picked: PickedFile) => Promise<T>;

export interface DrivePicker {
  phase: DrivePickerPhase;
  error: string | null;
  /** Gọi từ sự kiện bấm nút. `onSuccess` chỉ chạy khi còn mount; việc phải làm kể cả đã unmount đặt trong `submit`. */
  choose: <T>(submit: DrivePickerSubmit<T>, onSuccess: (result: T, picked: PickedFile) => void) => void;
  /** Hủy lượt đang nạp script / lấy token (pha `loading`): abort fetch, bỏ kết quả nạp, về `idle`. */
  cancel: () => void;
}

export function useDrivePicker({ errorMessage, onError }: UseDrivePickerOptions): DrivePicker {
  const [phase, setPhase] = useState<DrivePickerPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const session = usePickerSession();
  const queryClient = useQueryClient();
  const instanceId = useId();
  const attempt = useRef(0);

  /** Kết thúc lượt, mở khoá nút; `message` khác `null` → hiện lỗi. */
  const stop = (message: string | null) => {
    session.end();
    if (!session.isMounted()) return;
    setError(message);
    setPhase("idle");
  };

  const runSubmit = async <T>(
    picked: PickedFile,
    submit: DrivePickerSubmit<T>,
    onSuccess: (result: T, picked: PickedFile) => void,
  ) => {
    setPhase("attaching");
    try {
      const result = await submit(picked);
      session.end();
      if (!session.isMounted()) return;
      setPhase("idle");
      onSuccess(result, picked);
    } catch (caught) {
      onError?.(caught, picked.name);
      stop(errorMessage(caught, picked.name));
    }
  };

  const choose: DrivePicker["choose"] = (submit, onSuccess) => {
    const signal = session.begin();
    if (!signal) return;
    setError(null);
    setPhase("loading");
    const handleResult = (result: PickerResult) => {
      if (result.type === "ignore" || !session.isMounted()) return;
      session.closePicker();
      if (result.type === "cancel") stop(null);
      else if (result.type === "invalid") stop(PICKER_INVALID_MESSAGE);
      else void runSubmit(result, submit, onSuccess);
    };
    attempt.current += 1;
    const tokenSource = { queryClient, queryKey: ["picker-token", instanceId, attempt.current] };
    launchPicker(tokenSource, signal, session.isMounted, handleResult)
      .then((handle) => {
        if (!handle) return;
        session.adopt(handle);
        if (session.isMounted()) setPhase("picking");
      })
      .catch((caught: unknown) => {
        // Lượt đã bị hủy (abort / unmount): lỗi abort hay lỗi nạp script đến sau đều bỏ qua.
        if (signal.aborted || !session.isMounted()) return;
        onError?.(caught);
        stop(errorMessage(caught));
      });
  };

  const cancel = () => {
    if (phase === "loading") stop(null);
  };

  return { phase, error, choose, cancel };
}
