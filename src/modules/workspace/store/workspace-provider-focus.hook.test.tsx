import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { API_SPACE, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { ApiWorkspaceProvider } from "./workspace-api-provider";
import type { WorkspaceActions } from "./workspace-context";
import { useWorkspace, useWorkspaceActions } from "./workspace-store";

// Quay lại tab thì tải lại dữ liệu đã cũ, trừ khi còn lần ghi đang bay (T132).

const noop = () => undefined;

function Probe({ onActions }: { onActions: (actions: WorkspaceActions) => void }) {
  const { spaces } = useWorkspace();
  const actions = useWorkspaceActions();
  useEffect(() => onActions(actions), [actions, onActions]);
  return <p>{spaces.map((space) => space.name).join(",")}</p>;
}

function renderProvider() {
  // Như QueryProvider của app: tắt mặc định, workspace tự bật.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  const onActions = vi.fn<(actions: WorkspaceActions) => void>();
  render(
    <QueryClientProvider client={client}>
      <ApiWorkspaceProvider fallback={<p>Đang tải</p>} renderError={() => null} onError={noop} onUnauthorized={noop}>
        <Probe onActions={onActions} />
      </ApiWorkspaceProvider>
    </QueryClientProvider>,
  );
  const ageData = () => {
    for (const queryKey of Object.values(WORKSPACE_QUERY_KEYS)) client.getQueryCache().find({ queryKey })?.setState({ dataUpdatedAt: 1 });
  };
  return { ageData, actions: () => onActions.mock.lastCall![0] };
}

function returnToTab() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

it("dữ liệu đã cũ → quay lại tab thấy thay đổi từ máy khác", async () => {
  const api = fakeWorkspaceApi();
  const { ageData } = renderProvider();
  await screen.findByText("Marketing");

  api.db.spaces = [{ ...API_SPACE, name: "Đổi ở điện thoại" }];
  act(ageData);
  returnToTab();
  expect(await screen.findByText("Đổi ở điện thoại")).toBeInTheDocument();
});

it("còn lần ghi đang bay → quay lại tab không tải lại đè bản lạc quan", async () => {
  let release: (response: Response) => void = noop;
  const saved = { ...API_SPACE, name: "Tên mới" };
  const api = fakeWorkspaceApi((_url, init) =>
    init.method === "PATCH" ? new Promise<Response>((resolve) => (release = resolve)) : undefined,
  );
  const { ageData, actions } = renderProvider();
  await screen.findByText("Marketing");

  let write: Promise<unknown> = Promise.resolve();
  act(() => {
    write = actions().updateSpace("s1", { name: "Tên mới" });
  });
  await screen.findByText("Tên mới");
  await waitFor(() => expect(release).not.toBe(noop));
  act(ageData);
  returnToTab();
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(screen.getByText("Tên mới")).toBeInTheDocument();

  api.db.spaces = [saved];
  await act(async () => {
    release(json({ data: saved, error: null }));
    await write;
  });
  expect(screen.getByText("Tên mới")).toBeInTheDocument();
});
