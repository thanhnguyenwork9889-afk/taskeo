import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DriveFileItem } from "@/shared/types/types";
import { deferred, errorResponse, jsonResponse } from "@/test/fake-picker";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { ProjectDetail } from "./project-detail";

// Khối "Tài liệu dự án" + số đếm ở trang dự án (T034 · P2): configured đọc `GET /api/files?projectId=`,
// demo giữ store + hộp thoại dán liên kết. Tên `.hook.test.tsx` theo quy ước hai tầng test (docs/07).

const params = vi.hoisted(() => ({ id: "p1" }));

vi.mock("next/navigation", () => ({ ...nextNavigationMock(), useParams: () => params }));
// `DriveConnectPrompt` import tĩnh server action → chặn Prisma / `next/server` khỏi graph jsdom.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "api" };
const FILES_PATH = "/api/files";
const COUNTS_PATH = "/api/files/counts";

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
const LINKED: DriveFileItem = { ...PLAN, id: "f2", name: "Bảng giá", kind: "sheet", shortcut: true };

const filesResponse = (files: DriveFileItem[]) => jsonResponse({ data: { files } });

type CountEntry = { count: number; capped: boolean };
const countsResponse = (projects: Record<string, CountEntry>) => jsonResponse({ data: { spaces: {}, projects }, error: null });

/** Server giả: workspace + `/api/files` (danh sách) theo `handler` + `/api/files/counts` theo `counts`. */
function stubApi(
  handler: () => Response | Promise<Response> = () => filesResponse([PLAN, LINKED]),
  counts: () => Response | Promise<Response> = () => countsResponse({ p1: { count: 2, capped: false } }),
) {
  return fakeWorkspaceApi((url) => {
    if (url === COUNTS_PATH) return counts();
    return url.startsWith(FILES_PATH) ? handler() : undefined;
  });
}

const listUrls = (api: ReturnType<typeof stubApi>) =>
  api.fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith(`${FILES_PATH}?`));
const countUrls = (api: ReturnType<typeof stubApi>) =>
  api.fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url === COUNTS_PATH);

const docsSection = () => screen.getByRole("heading", { name: "Tài liệu dự án" }).closest("section") as HTMLElement;
/** Badge số đếm cạnh tiêu đề khối. */
const docsBadge = () => screen.getByRole("heading", { name: "Tài liệu dự án" }).nextElementSibling;
const headerCount = () => screen.getByText(/ tài liệu$/, { selector: "header span" });

describe("ProjectDetail · Tài liệu dự án (configured)", () => {
  it("GET /api/files?projectId=<id route>&limit=100 (không phải spaceId), hiện file và dòng phụ", async () => {
    params.id = "p1";
    const api = stubApi();
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    // Test đầu file trả giá khởi động nguội: 1 giây mặc định không đủ khi chạy cả bộ.
    const plan = await screen.findByRole("link", { name: /Kế hoạch quý/ }, { timeout: 5000 });
    expect(within(plan).getByText("Tài liệu Drive")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Bảng giá/ })).getByText("Gắn từ Drive")).toBeInTheDocument();
    expect(new Set(listUrls(api))).toEqual(new Set(["/api/files?projectId=p1&limit=100"]));
  });

  it("badge khối + 'N tài liệu' ở header: '–' khi đang tải, rồi số từ counts (một request counts)", async () => {
    params.id = "p1";
    const later = deferred<Response>();
    const api = stubApi(undefined, () => later.promise);
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);
    await screen.findByRole("heading", { name: "Ra mắt" });

    await waitFor(() => expect(headerCount()).toHaveTextContent(/^– tài liệu$/));
    expect(docsBadge()).toHaveTextContent(/^–$/);

    await act(async () => later.resolve(countsResponse({ p1: { count: 2, capped: false } })));

    await waitFor(() => expect(headerCount()).toHaveTextContent(/^2 tài liệu$/));
    expect(docsBadge()).toHaveTextContent(/^2$/);
    expect(countUrls(api)).toHaveLength(1);
  });

  it("capped → 'N+' ở header và badge", async () => {
    params.id = "p1";
    stubApi(undefined, () => countsResponse({ p1: { count: 100, capped: true } }));
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    await waitFor(() => expect(headerCount()).toHaveTextContent(/^100\+ tài liệu$/));
    expect(docsBadge()).toHaveTextContent(/^100\+$/);
  });

  it("dự án thiếu khỏi counts → '–', danh sách vẫn hiện từ /api/files", async () => {
    params.id = "p1";
    const api = stubApi(undefined, () => countsResponse({}));
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    await screen.findByRole("link", { name: /Kế hoạch quý/ });
    await waitFor(() => expect(countUrls(api)).toHaveLength(1));
    expect(headerCount()).toHaveTextContent(/^– tài liệu$/);
    expect(docsBadge()).toHaveTextContent(/^–$/);
  });

  it("counts lỗi 401 → '–', không phải 0", async () => {
    params.id = "p1";
    const api = stubApi(undefined, () => errorResponse(401, "unauthorized"));
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    await screen.findByRole("link", { name: /Kế hoạch quý/ });
    await waitFor(() => expect(countUrls(api)).toHaveLength(1));
    expect(headerCount()).toHaveTextContent(/^– tài liệu$/);
  });

  it("danh sách 401 → câu hết phiên trong khối, không có nút Thử lại (T126)", async () => {
    params.id = "p1";
    stubApi(() => errorResponse(401, "unauthorized"));
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    await screen.findByRole("heading", { name: "Tài liệu dự án" });
    const alert = await within(docsSection()).findByRole("alert");
    expect(alert).toHaveTextContent("Phiên đăng nhập đã hết hạn");
    expect(within(alert).queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  it("danh sách 403 drive_not_connected → lời mời kết nối ngay trong khối (T126)", async () => {
    params.id = "p1";
    stubApi(() => errorResponse(403, "drive_not_connected"));
    await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);

    await screen.findByRole("heading", { name: "Tài liệu dự án" });
    expect(await within(docsSection()).findByText("Kết nối Google Drive để xem tài liệu")).toBeInTheDocument();
  });

  it("nút Tạo / Gắn trong khối truyền spaceId + projectId", async () => {
    params.id = "p1";
    stubApi();
    const { openCreate } = await renderSuspendedInShell(<ProjectDetail />, CONFIGURED);
    await screen.findByRole("link", { name: /Kế hoạch quý/ });

    const section = docsSection();
    await userEvent.click(within(section).getByRole("button", { name: "Tạo tài liệu" }));
    await userEvent.click(await within(section).findByRole("button", { name: "Gắn file từ Drive" }));
    expect(openCreate).toHaveBeenNthCalledWith(1, { kind: "doc", spaceId: "s1", projectId: "p1" });
    expect(openCreate).toHaveBeenNthCalledWith(2, { kind: "attach", spaceId: "s1", projectId: "p1" });
  });
});

describe("ProjectDetail · Tài liệu dự án (demo)", () => {
  it("không gọi /api/files, hiện file + số đếm từ store, nút gắn mở hộp thoại dán liên kết", async () => {
    params.id = "pj-blog";
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    const { openCreate } = await renderSuspendedInShell(<ProjectDetail />);

    expect(await screen.findByText("Kế hoạch nội dung Blog")).toBeInTheDocument();
    const section = docsSection();
    expect(within(section).getByText("Định hướng hình ảnh Blog")).toBeInTheDocument();
    expect(docsBadge()).toHaveTextContent(/^3$/);
    expect(headerCount()).toHaveTextContent(/^3 tài liệu$/);

    await userEvent.click(within(section).getByRole("button", { name: "Gắn file từ Drive" }));
    expect(await screen.findByRole("dialog", { name: "Gắn file từ Drive" })).toBeInTheDocument();
    expect(openCreate).not.toHaveBeenCalled();
    expect(spy.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith(FILES_PATH))).toHaveLength(0);
  });
});
