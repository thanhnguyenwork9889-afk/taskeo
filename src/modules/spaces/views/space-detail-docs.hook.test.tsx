import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DriveFileItem } from "@/shared/types/types";
import { deferred, errorResponse, jsonResponse } from "@/test/fake-picker";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { SpaceDetail } from "./space-detail";

// Tab Tài liệu + số đếm tài liệu ở trang không gian (T034 · P2): configured đọc `GET /api/files?spaceId=`,
// demo giữ store. Tên `.hook.test.tsx` theo quy ước hai tầng test (docs/07).

const params = vi.hoisted(() => ({ id: "s1" }));

vi.mock("next/navigation", () => ({ ...nextNavigationMock(), useParams: () => params }));
// `DriveConnectPrompt` import tĩnh server action → chặn Prisma / `next/server` khỏi graph jsdom.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "api" };
const FILES_PATH = "/api/files";

const PLAN: DriveFileItem = {
  id: "f1",
  name: "Kế hoạch quý",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
  modifiedAt: "2026-11-30T09:00:00.000Z",
  spaceId: "s1",
  projectId: "p1",
  spaceName: "Marketing",
  projectName: "Ra mắt",
  shortcut: false,
};
const LOOSE: DriveFileItem = { ...PLAN, id: "f2", name: "Ghi chú chung", kind: "sheet", projectId: null, projectName: null };

const filesResponse = (files: DriveFileItem[]) => jsonResponse({ data: { files } });

/** Server giả: 4 route workspace + `/api/files` theo `handler`. */
function stubApi(handler: () => Response | Promise<Response> = () => filesResponse([PLAN, LOOSE])) {
  return fakeWorkspaceApi((url) => (url.startsWith(FILES_PATH) ? handler() : undefined));
}

function fileUrls(api: ReturnType<typeof stubApi>): string[] {
  return api.fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith(FILES_PATH));
}

const docsTab = () => screen.getByRole("tab", { name: /Tài liệu/ });
/** Ô số của thẻ thống kê "Tài liệu" (dòng ngay dưới hàng nhãn + icon). */
const docsStat = () => {
  const stats = screen.getByRole("region", { name: "Tổng hợp không gian" });
  return within(stats).getByText("Tài liệu", { selector: "p" }).parentElement?.nextElementSibling;
};

async function openDocsTab() {
  await userEvent.click(await screen.findByRole("tab", { name: /Tài liệu/ }));
}

describe("SpaceDetail · Tài liệu (configured)", () => {
  it("mở tab → GET /api/files?spaceId=<id route>&limit=100, hiện file và dòng phụ", async () => {
    params.id = "s1";
    const api = stubApi();
    await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);
    await openDocsTab();

    const plan = await screen.findByRole("link", { name: /Kế hoạch quý/ });
    expect(within(plan).getByText("Ra mắt")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Ghi chú chung/ })).getByText("Không gắn dự án")).toBeInTheDocument();
    expect(new Set(fileUrls(api))).toEqual(new Set(["/api/files?spaceId=s1&limit=100"]));
  });

  it("badge tab + thẻ thống kê: '–' khi đang tải, rồi số file khi có dữ liệu", async () => {
    params.id = "s1";
    const later = deferred<Response>();
    stubApi(() => later.promise);
    await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);
    await screen.findByRole("heading", { name: "Marketing" });

    await waitFor(() => expect(docsTab()).toHaveTextContent(/Tài liệu–$/));
    expect(docsStat()).toHaveTextContent(/^–$/);

    await act(async () => later.resolve(filesResponse([PLAN, LOOSE])));

    await waitFor(() => expect(docsTab()).toHaveTextContent(/Tài liệu2$/));
    expect(docsStat()).toHaveTextContent(/^2$/);
  });

  it("401 → số đếm vẫn '–', không phải 0", async () => {
    params.id = "s1";
    stubApi(() => errorResponse(401, "unauthorized"));
    await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);
    await openDocsTab();

    await screen.findByRole("alert");
    expect(docsTab()).toHaveTextContent(/Tài liệu–$/);
    expect(docsStat()).toHaveTextContent(/^–$/);
  });

  it("một nút 'Tạo tài liệu' trong card, thêm nút 'Gắn file từ Drive' gọi openCreate attach với spaceId", async () => {
    params.id = "s1";
    stubApi();
    const { openCreate } = await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);
    await openDocsTab();

    const panel = screen.getByRole("tabpanel");
    await within(panel).findByRole("link", { name: /Kế hoạch quý/ });
    expect(within(panel).getAllByRole("button", { name: /Tạo tài liệu/ })).toHaveLength(1);

    await userEvent.click(within(panel).getByRole("button", { name: "Tạo tài liệu" }));
    await userEvent.click(await within(panel).findByRole("button", { name: "Gắn file từ Drive" }));
    expect(openCreate).toHaveBeenNthCalledWith(1, { kind: "doc", spaceId: "s1", projectId: undefined });
    expect(openCreate).toHaveBeenNthCalledWith(2, { kind: "attach", spaceId: "s1", projectId: undefined });
  });
});

describe("SpaceDetail · số tài liệu trên thẻ dự án (T117)", () => {
  const projectCard = () => screen.getByRole("link", { name: /Ra mắt/ });

  it("configured: thẻ dự án hiện số file Drive của dự án (3), không phải số store", async () => {
    params.id = "s1";
    const api = fakeWorkspaceApi((url) => {
      if (url.startsWith("/api/files?projectId=p1")) return filesResponse([PLAN, LOOSE, { ...PLAN, id: "f3" }]);
      if (url.startsWith(FILES_PATH)) return filesResponse([PLAN]);
      return undefined;
    });
    await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);

    await waitFor(() => expect(projectCard()).toHaveTextContent("3 tài liệu"));
    expect(fileUrls(api)).toContain("/api/files?projectId=p1&limit=100");
  });

  it("configured: API lỗi 401 → thẻ dự án hiện '–', không phải 0", async () => {
    params.id = "s1";
    fakeWorkspaceApi((url) => (url.startsWith(FILES_PATH) ? errorResponse(401, "unauthorized") : undefined));
    await renderSuspendedInShell(<SpaceDetail />, CONFIGURED);

    await waitFor(() => expect(projectCard()).toHaveTextContent("– tài liệu"));
    expect(projectCard()).not.toHaveTextContent("0 tài liệu");
  });

  it("demo: thẻ dự án hiện số file trong store, không gọi /api/files", async () => {
    params.id = "sp-viewix";
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    await renderSuspendedInShell(<SpaceDetail />);

    const card = await screen.findByRole("link", { name: /Website redesign/ });
    expect(card).toHaveTextContent("1 tài liệu");
    expect(screen.getByRole("link", { name: /Viewix Content/ })).toHaveTextContent("3 tài liệu");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("SpaceDetail · Tài liệu (demo)", () => {
  it("không gọi /api/files, hiện file + số đếm từ store như cũ", async () => {
    params.id = "sp-viewix";
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    const { openCreate } = await renderSuspendedInShell(<SpaceDetail />);
    await openDocsTab();

    const panel = screen.getByRole("tabpanel");
    const row = await within(panel).findByText("Kế hoạch phát triển Q3");
    expect(row).toBeInTheDocument();
    expect(within(panel).getByText("Brand strategy")).toBeInTheDocument();
    expect(docsTab()).toHaveTextContent(/Tài liệu5$/);
    expect(docsStat()).toHaveTextContent(/^05$/);
    expect(within(panel).queryByRole("button", { name: "Gắn file từ Drive" })).not.toBeInTheDocument();

    await userEvent.click(within(panel).getByRole("button", { name: /Tạo tài liệu/ }));
    expect(openCreate).toHaveBeenCalledWith({ kind: "doc", spaceId: "sp-viewix" });
    expect(spy.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith(FILES_PATH))).toHaveLength(0);
  });
});
