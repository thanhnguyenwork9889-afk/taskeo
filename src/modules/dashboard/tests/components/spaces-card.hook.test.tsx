import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorResponse, jsonResponse } from "@/test/fake-picker";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { SpacesCard } from "../../components/spaces-card";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "api" };
const COUNTS_PATH = "/api/files/counts";
const FIRST_LOAD = { timeout: 4_000 };

const countsResponse = (spaces: Record<string, { count: number; capped: boolean }>) =>
  jsonResponse({ data: { spaces, projects: {} }, error: null });

const spaceCard = (name: RegExp) => screen.getByRole("link", { name });
const countCalls = (api: ReturnType<typeof fakeWorkspaceApi>) =>
  api.fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith("/api/files"));

describe("SpacesCard · số tài liệu (configured)", () => {
  it("lấy số file Drive của không gian (3) từ /api/files/counts, không phải số store; dự án / công việc giữ nguyên", async () => {
    const api = fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ s1: { count: 3, capped: false } }) : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 dự án · 0 công việc · 3 tài liệu"), FIRST_LOAD);
    expect(countCalls(api)).toEqual([COUNTS_PATH]);
  });

  it("nhiều không gian → vẫn ĐÚNG 1 fetch /api/files/counts, số khớp từng không gian", async () => {
    const api = fakeWorkspaceApi((url) =>
      url === COUNTS_PATH
        ? countsResponse({ s1: { count: 3, capped: false }, s2: { count: 7, capped: false }, s3: { count: 0, capped: false } })
        : undefined,
    );
    api.db.spaces = [
      ...api.db.spaces,
      { ...(api.db.spaces[0] as object), id: "s2", name: "Kinh doanh" },
      { ...(api.db.spaces[0] as object), id: "s3", name: "Nhân sự" },
    ];
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("3 tài liệu"), FIRST_LOAD);
    expect(spaceCard(/Kinh doanh/)).toHaveTextContent("7 tài liệu");
    expect(spaceCard(/Nhân sự/)).toHaveTextContent("0 tài liệu");
    expect(countCalls(api)).toEqual([COUNTS_PATH]);
  });

  it("capped → 'N+'", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ s1: { count: 100, capped: true } }) : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("100+ tài liệu"), FIRST_LOAD);
  });

  it("không gian thiếu khỏi counts (vượt trần) → '–'", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({}) : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 dự án · 0 công việc · – tài liệu"), FIRST_LOAD);
  });

  it("API lỗi 401 → '–' chứ không phải 0", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? errorResponse(401, "unauthorized") : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 dự án · 0 công việc · – tài liệu"), FIRST_LOAD);
  });

  it("đang tải → '–', rồi mới ra số", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? gate.then(() => countsResponse({ s1: { count: 1, capped: false } })) : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("– tài liệu"), FIRST_LOAD);
    release();
    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 tài liệu"));
  });
});

describe("SpacesCard · số tài liệu (demo)", () => {
  it("hiện số store, không gọi /api/files", async () => {
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    await renderSuspendedInShell(<SpacesCard />);

    const card = await screen.findByRole("link", { name: /Viewix Factory/ });
    expect(card).toHaveTextContent("3 dự án · 9 công việc · 5 tài liệu");
    expect(spy).not.toHaveBeenCalled();
  });
});
