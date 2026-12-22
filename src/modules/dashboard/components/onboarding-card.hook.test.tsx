import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { resetOnboardingSessionForTest } from "../hooks/use-onboarding-dismissed";
import { ONBOARDING_DISMISSED_KEY } from "../services/onboarding-state";
import { OnboardingCard } from "./onboarding-card";

// Thẻ "Bắt đầu nhanh" (T092): bước tự đánh dấu theo dữ liệu workspace, nút mở hộp thoại tạo, và việc ẩn nhớ ở
// localStorage. Dùng workspace API giả để có workspace trống / có dữ liệu.

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: false, workspace: "api" };
const FIRST_LOAD = { timeout: 4_000 };

beforeEach(() => {
  window.localStorage.clear();
  resetOnboardingSessionForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function emptyWorkspace() {
  const api = fakeWorkspaceApi();
  api.db.spaces = [];
  api.db.projects = [];
  api.db.tasks = [];
  return api;
}

const TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};

const card = () => screen.findByRole("region", { name: "Bắt đầu nhanh" }, FIRST_LOAD);

describe("OnboardingCard", () => {
  it("workspace trống → 0/2, hai nút hành động, các mẹo", async () => {
    emptyWorkspace();
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);

    const region = await card();
    expect(within(region).getByText("Hoàn thành 0/2 bước để làm quen với Taskeo.")).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Tạo không gian" })).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Thêm công việc" })).toBeInTheDocument();
    expect(within(region).getByText(/Ctrl \+ K/)).toBeInTheDocument();
  });

  it("bấm nút từng bước → mở hộp thoại tạo đúng loại (space / task)", async () => {
    emptyWorkspace();
    const { openCreate } = await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);
    const region = await card();

    await userEvent.click(within(region).getByRole("button", { name: "Tạo không gian" }));
    await userEvent.click(within(region).getByRole("button", { name: "Thêm công việc" }));

    expect(openCreate).toHaveBeenNthCalledWith(1, { kind: "space" });
    expect(openCreate).toHaveBeenNthCalledWith(2, { kind: "task" });
  });

  it("đã có không gian và công việc → 2/2, tiêu đề 'Bạn đã sẵn sàng', không còn nút hành động", async () => {
    fakeWorkspaceApi().db.tasks = [TASK];
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);

    const region = await card();
    await waitFor(() => expect(within(region).getByRole("heading", { name: "Bạn đã sẵn sàng" })).toBeInTheDocument());
    expect(within(region).queryByRole("button", { name: "Tạo không gian" })).not.toBeInTheDocument();
    expect(within(region).getAllByText("(đã xong)", { exact: false })).toHaveLength(2);
  });

  it("chỉ có không gian → 1/2, còn nút Thêm công việc", async () => {
    const api = fakeWorkspaceApi();
    api.db.tasks = [];
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);

    const region = await card();
    expect(within(region).getByText("Hoàn thành 1/2 bước để làm quen với Taskeo.")).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: "Tạo không gian" })).not.toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Thêm công việc" })).toBeInTheDocument();
  });

  it("Ẩn hướng dẫn → thẻ biến mất và ghi localStorage; lần mở sau vẫn ẩn", async () => {
    emptyWorkspace();
    const first = await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);
    await userEvent.click(within(await card()).getByRole("button", { name: "Ẩn hướng dẫn" }));

    await waitFor(() => expect(screen.queryByRole("region", { name: "Bắt đầu nhanh" })).not.toBeInTheDocument());
    expect(window.localStorage.getItem(ONBOARDING_DISMISSED_KEY)).toBe("1");

    first.unmount();
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);
    await act(async () => undefined);
    expect(screen.queryByRole("region", { name: "Bắt đầu nhanh" })).not.toBeInTheDocument();
  });

  it("đã ẩn từ trước (localStorage) → không render thẻ", async () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
    emptyWorkspace();
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);
    await act(async () => undefined);

    expect(screen.queryByRole("region", { name: "Bắt đầu nhanh" })).not.toBeInTheDocument();
  });

  it("localStorage ghi lỗi → vẫn ẩn được trong phiên, không ném", async () => {
    emptyWorkspace();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);

    await userEvent.click(within(await card()).getByRole("button", { name: "Ẩn hướng dẫn" }));

    await waitFor(() => expect(screen.queryByRole("region", { name: "Bắt đầu nhanh" })).not.toBeInTheDocument());
  });

  it("localStorage đọc lỗi → coi như đã ẩn (không hiện thẻ không ẩn được)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    emptyWorkspace();
    await renderSuspendedInShell(<OnboardingCard />, CONFIGURED);
    await act(async () => undefined);

    expect(screen.queryByRole("region", { name: "Bắt đầu nhanh" })).not.toBeInTheDocument();
  });
});
