import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GMAIL_INBOX_URL } from "@/shared/utils/google/gmail";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { jsonResponse, errorResponse } from "@/test/fake-picker";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { GmailCard } from "../../components/gmail-card";

// Thẻ Gmail ở trang Hôm nay: demo / chưa kết nối / đang tải / lỗi / số thư, và nút mở Gmail.

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), connectGoogleGmail: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const CONFIGURED: RenderInShellOptions = { isDemo: false, gmailConnected: true, workspace: "api" };
const UNREAD_PATH = "/api/gmail/unread";
const FIRST_LOAD = { timeout: 4_000 };

const unread = (count: number) => jsonResponse({ data: { unread: count }, error: null });
const unreadCalls = (api: ReturnType<typeof fakeWorkspaceApi>) =>
  api.fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url === UNREAD_PATH);

describe("GmailCard", () => {
  it("đã kết nối → hiện số thư chưa đọc và nút Mở Gmail (tab mới, rel an toàn)", async () => {
    const api = fakeWorkspaceApi((url) => (url === UNREAD_PATH ? unread(12) : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);

    expect(await screen.findByText("12", {}, FIRST_LOAD)).toBeInTheDocument();
    expect(screen.getByText("thư chưa đọc")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Mở Gmail/ });
    expect(link).toHaveAttribute("href", GMAIL_INBOX_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(unreadCalls(api)).toHaveLength(1);
  });

  it("0 thư → 'Không có thư chưa đọc'; số rất lớn → 999+", async () => {
    fakeWorkspaceApi((url) => (url === UNREAD_PATH ? unread(0) : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);
    expect(await screen.findByText("Không có thư chưa đọc", {}, FIRST_LOAD)).toBeInTheDocument();
  });

  it("số lớn hơn trần hiển thị → '999+'", async () => {
    fakeWorkspaceApi((url) => (url === UNREAD_PATH ? unread(48_213) : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);
    expect(await screen.findByText("999+", {}, FIRST_LOAD)).toBeInTheDocument();
  });

  it("chưa cấp quyền → lời mời kết nối, không gọi API", async () => {
    const api = fakeWorkspaceApi();
    await renderSuspendedInShell(<GmailCard />, { ...CONFIGURED, gmailConnected: false });

    expect(await screen.findByRole("button", { name: "Kết nối Gmail" }, FIRST_LOAD)).toBeInTheDocument();
    expect(unreadCalls(api)).toHaveLength(0);
  });

  it("API báo 403 gmail_not_connected (quyền bị thu hồi) → quay về lời mời kết nối", async () => {
    fakeWorkspaceApi((url) => (url === UNREAD_PATH ? errorResponse(403, "gmail_not_connected") : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);

    expect(await screen.findByRole("button", { name: "Kết nối Gmail" }, FIRST_LOAD)).toBeInTheDocument();
  });

  it("đang tải → khung chờ", async () => {
    fakeWorkspaceApi((url) => (url === UNREAD_PATH ? new Promise<Response>(() => undefined) : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);

    expect(await screen.findByRole("status", { name: "Đang tải số thư chưa đọc" }, FIRST_LOAD)).toBeInTheDocument();
  });

  it("401 → câu hết phiên, không có nút Thử lại", async () => {
    fakeWorkspaceApi((url) => (url === UNREAD_PATH ? errorResponse(401, "unauthorized") : undefined));
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);

    const alert = await screen.findByRole("alert", {}, FIRST_LOAD);
    expect(alert).toHaveTextContent("Phiên đăng nhập đã hết hạn");
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  it("lỗi máy chủ → Thử lại gọi lại API rồi hiện số", async () => {
    let failing = true;
    const api = fakeWorkspaceApi((url) => {
      if (url !== UNREAD_PATH) return undefined;
      return failing ? jsonResponse({ data: null, error: { message: "Gmail lỗi" } }, 502) : unread(4);
    });
    await renderSuspendedInShell(<GmailCard />, CONFIGURED);
    // Một lần thử lại tự động của TanStack (5xx) rồi mới hiện lỗi.
    const retry = await screen.findByRole("button", { name: "Thử lại" }, { timeout: 6_000 });
    failing = false;

    await userEvent.click(retry);

    await waitFor(() => expect(screen.getByText("4")).toBeInTheDocument());
    expect(unreadCalls(api).length).toBeGreaterThanOrEqual(3);
  });

  it("demo → không gọi API, nói cần đăng nhập Google", async () => {
    const api = fakeWorkspaceApi();
    await renderSuspendedInShell(<GmailCard />, { isDemo: true });

    expect(await screen.findByText(/Chế độ demo không có Gmail/, {}, FIRST_LOAD)).toBeInTheDocument();
    expect(unreadCalls(api)).toHaveLength(0);
  });
});
