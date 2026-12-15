import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorResponse, jsonResponse } from "@/test/fake-picker";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { SpacesCard } from "./spaces-card";

// T117: thẻ không gian ở Tổng quan — số tài liệu configured lấy từ Drive (`/api/files?spaceId=`),
// demo giữ số store; số dự án / công việc không đổi.

vi.mock("next/navigation", () => nextNavigationMock());
// `DriveConnectPrompt` import tĩnh server action → chặn Prisma / `next/server` khỏi graph jsdom.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "api" };
const FILES_PATH = "/api/files";

const driveFile = (id: string) => ({
  id,
  name: `Tài liệu ${id}`,
  kind: "doc",
  url: `https://docs.google.com/document/d/${id}/edit`,
  modifiedAt: "2026-11-30T09:00:00.000Z",
  spaceId: "s1",
  projectId: null,
  spaceName: "Marketing",
  projectName: null,
  shortcut: false,
});

const spaceCard = (name: RegExp) => screen.getByRole("link", { name });

describe("SpacesCard · số tài liệu (configured)", () => {
  it("lấy số file Drive của không gian (3), không phải số store; dự án / công việc giữ nguyên", async () => {
    const api = fakeWorkspaceApi((url) =>
      url.startsWith(FILES_PATH) ? jsonResponse({ data: { files: ["a", "b", "c"].map(driveFile) } }) : undefined,
    );
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 dự án · 0 công việc · 3 tài liệu"));
    expect(api.fetchMock.mock.calls.map(([input]) => String(input))).toContain("/api/files?spaceId=s1&limit=100");
  });

  it("API lỗi 401 → '–' chứ không phải 0", async () => {
    fakeWorkspaceApi((url) => (url.startsWith(FILES_PATH) ? errorResponse(401, "unauthorized") : undefined));
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("1 dự án · 0 công việc · – tài liệu"));
  });

  it("đang tải → '–', rồi mới ra số", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fakeWorkspaceApi((url) =>
      url.startsWith(FILES_PATH) ? gate.then(() => jsonResponse({ data: { files: [driveFile("a")] } })) : undefined,
    );
    await renderSuspendedInShell(<SpacesCard />, CONFIGURED);

    await waitFor(() => expect(spaceCard(/Marketing/)).toHaveTextContent("– tài liệu"));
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
