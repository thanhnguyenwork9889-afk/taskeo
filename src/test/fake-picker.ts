import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement, type ReactNode } from "react";
import { vi, type Mock } from "vitest";
import type * as GooglePicker from "@/modules/docs/services/google-picker";
import type { PickerResult } from "@/modules/docs/services/google-picker";
import { UIContext, type UIContextValue } from "@/shared/components/layout/ui-context";
import { toISODate } from "@/shared/utils/dates";

// Google Picker giả cho test hook chạy luồng "Chọn từ Google Drive" (T033 · P1). Dùng trong file test:
//
//   vi.mock("./google-picker", async (importActual) => {
//     const { fakeGooglePickerModule } = await import("@/test/fake-picker");
//     return fakeGooglePickerModule(await importActual());
//   });
//
// `loadPickerScript` resolve ngay; `openPicker` giữ callback `onResult` ở `fakePicker` để test tự bắn kết
// quả (đã parse), trả `{ dispose }` là spy. Các export khác (`PickerLoadError`, `buildPickerOptions`, …)
// giữ bản thật. Test cũng phải đặt `window.google = { picker: {} }` (`vi.stubGlobal`) để hook có namespace.

interface FakePickerState {
  /** Callback của Picker mở gần nhất; `null` = chưa mở lần nào kể từ `resetFakePicker()`. */
  onResult: ((result: PickerResult) => void) | null;
  /** Spy `dispose` của từng Picker đã mở, theo thứ tự. */
  disposers: Mock<() => void>[];
}

export const fakePicker: FakePickerState = { onResult: null, disposers: [] };

export function resetFakePicker(): void {
  fakePicker.onResult = null;
  fakePicker.disposers = [];
}

/** Bắn một kết quả vào Picker đang mở; chưa mở thì ném để test sai lộ ra ngay. */
export function emitPickerResult(result: PickerResult): void {
  if (!fakePicker.onResult) throw new Error("Picker giả chưa được mở");
  fakePicker.onResult(result);
}

export function fakeGooglePickerModule(actual: typeof GooglePicker): typeof GooglePicker {
  return {
    ...actual,
    loadPickerScript: vi.fn(async () => {}),
    openPicker: vi.fn((_ns, _options, onResult: (result: PickerResult) => void) => {
      const dispose = vi.fn<() => void>();
      fakePicker.onResult = onResult;
      fakePicker.disposers = [...fakePicker.disposers, dispose];
      return { dispose };
    }),
  };
}

export const PICKER_TOKEN_BODY = {
  data: { accessToken: "token-test", expiresAt: null, developerKey: "key-test", appId: "app-test" },
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export function errorResponse(status: 401 | 403, code = "test_error"): Response {
  return jsonResponse({ error: { message: "lỗi kỹ thuật", code } }, status);
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

export type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** `fetch` giả theo đường dẫn (khớp tiền tố); đường không khai → 404 để test thấy request lạ. */
export function stubRoutes(routes: Record<string, FetchHandler>): Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>> {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    return path ? routes[path](url, init) : jsonResponse({ error: { message: "không có route" } }, 404);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

/** Các lần gọi `fetch` tới `path` (khớp tiền tố), kèm `init`. */
export function callsTo(
  spy: Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>,
  path: string,
): (RequestInit | undefined)[] {
  return spy.mock.calls.filter(([input]) => String(input).startsWith(path)).map(([, init]) => init);
}

export interface PickerHookShell {
  wrapper: (props: { children: ReactNode }) => ReactElement;
  notify: Mock<(message: string) => void>;
  queryClient: QueryClient;
}

/**
 * Provider tối thiểu cho hook Picker dùng với `renderHook`: `QueryClientProvider` (mỗi lần một client mới,
 * `retry: false`) → `UIContext.Provider` (`notify` là spy; viewer không dùng tới). Hook Picker không gọi
 * `useViewer()` nên không cần `<Suspense>`.
 */
export function pickerHookShell(): PickerHookShell {
  const notify = vi.fn<(message: string) => void>();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const now = new Date("2026-12-01T09:00:00.000Z");
  const value: UIContextValue = {
    viewerPromise: Promise.resolve(null),
    now,
    today: toISODate(now),
    query: "",
    setQuery: vi.fn(),
    notify,
    openCreate: vi.fn(),
    openSearch: vi.fn(),
  };
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, createElement(UIContext.Provider, { value }, children));
  return { wrapper, notify, queryClient };
}
