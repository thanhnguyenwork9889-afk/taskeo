import type { QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { signOutAction } from "@/server/auth/actions";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { hardNavigate } from "./hard-navigate";
import { Topbar } from "./topbar";

// Đăng xuất (T029 · R5): sau khi server action xong phải xoá cache TanStack Query và điều hướng
// **toàn trang** về /login — không để dữ liệu workspace còn trong bộ nhớ cho nút Back
// (node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md, "State and authentication").

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/server/auth/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));
vi.mock("./hard-navigate", () => ({ hardNavigate: vi.fn() }));

/** Lỗi mà promise của server action reject khi action gọi `redirect()` (Next 16, server-action-reducer). */
const redirectError = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/login;303;" });

async function signOutFromMenu(onClient: (client: QueryClient) => void = () => {}) {
  const user = userEvent.setup();
  const result = await renderSuspendedInShell(<Topbar onOpenMenu={() => {}} />, { isDemo: false });
  onClient(result.queryClient);
  result.queryClient.setQueryData(["workspace", "tasks"], [{ id: "t1", title: "Bí mật" }]);
  await user.click(await screen.findByRole("button", { name: /Thanh/ }));
  await user.click(screen.getByRole("button", { name: "Đăng xuất" }));
  return result;
}

describe("Topbar · đăng xuất", () => {
  it("action redirect (promise reject) → xoá cache rồi điều hướng toàn trang về /login", async () => {
    const cacheSizeAtNavigate: number[] = [];
    vi.mocked(signOutAction).mockRejectedValue(redirectError);
    let client: QueryClient | undefined;
    vi.mocked(hardNavigate).mockImplementation(() => {
      cacheSizeAtNavigate.push(client?.getQueryCache().getAll().length ?? -1);
    });
    const { queryClient } = await signOutFromMenu((c) => (client = c));

    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(signOutAction).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(["workspace", "tasks"])).toBeUndefined();
    expect(cacheSizeAtNavigate).toEqual([0]);
  });

  it("chỉ xoá cache sau khi action xong (phiên đã bị xoá ở server)", async () => {
    let finish: () => void = () => {};
    vi.mocked(signOutAction).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const { queryClient } = await signOutFromMenu();

    await waitFor(() => expect(signOutAction).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData(["workspace", "tasks"])).toBeDefined();
    expect(hardNavigate).not.toHaveBeenCalled();

    finish();
    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(queryClient.getQueryData(["workspace", "tasks"])).toBeUndefined();
  });
});
