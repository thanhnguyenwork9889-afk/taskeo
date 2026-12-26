import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement, type ReactNode } from "react";
import { vi, type Mock } from "vitest";
import type * as GooglePicker from "@/modules/docs/services/attach/google-picker";
import type { PickerResult } from "@/modules/docs/services/attach/google-picker";
import { UIContext, type UIContextValue } from "@/shared/components/layout/ui-context";
import { toISODate } from "@/shared/utils/dates/dates";

// Thay `./google-picker` bằng `vi.mock(…, fakeGooglePickerModule)`; test cũng phải đặt `window.google = { picker: {} }` (`vi.stubGlobal`) để hook có namespace.

interface FakePickerState {
  onResult: ((result: PickerResult) => void) | null;
  disposers: Mock<() => void>[];
}

export const fakePicker: FakePickerState = { onResult: null, disposers: [] };

export function resetFakePicker(): void {
  fakePicker.onResult = null;
  fakePicker.disposers = [];
}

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

export function stubRoutes(routes: Record<string, FetchHandler>): Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>> {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    return path ? routes[path](url, init) : jsonResponse({ error: { message: "không có route" } }, 404);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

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

/** Hook Picker không gọi `useViewer()` nên không cần `<Suspense>`. */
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
