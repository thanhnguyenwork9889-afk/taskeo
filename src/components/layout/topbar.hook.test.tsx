import type { QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { signOutAction } from "@/modules/auth/services/actions";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { hardNavigate } from "@/modules/auth/components/hard-navigate";
import { SIGN_OUT_FAILED_MESSAGE } from "@/modules/auth/hooks/use-sign-out";
import { Topbar } from "./topbar";

// Đăng xuất (T029 · R5): sau khi server action xong phải xoá cache TanStack Query và điều hướng
// **toàn trang** về /login — không để dữ liệu workspace còn trong bộ nhớ cho nút Back
// (node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md, "State and authentication").

// `use-sign-out` dùng `unstable_rethrow` thật của `next/navigation` để nhận ra lỗi redirect (R17).
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<object>()), ...nextNavigationMock() }));
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));
vi.mock("@/modules/auth/components/hard-navigate", () => ({ hardNavigate: vi.fn() }));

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

  it("action lỗi thật (không phải redirect) → ở lại trang, giữ cache, báo lỗi; bấm lại được", async () => {
    vi.mocked(signOutAction).mockRejectedValue(new Error("Failed to fetch"));
    const { queryClient, notify } = await signOutFromMenu();

    await waitFor(() => expect(notify).toHaveBeenCalledWith(SIGN_OUT_FAILED_MESSAGE));
    expect(hardNavigate).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["workspace", "tasks"])).toBeDefined();
    await waitFor(() => expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeEnabled());

    vi.mocked(signOutAction).mockRejectedValue(redirectError);
    await userEvent.setup().click(screen.getByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(signOutAction).toHaveBeenCalledTimes(2);
  });

  it("gửi hai lần khi lần đầu chưa xong → chỉ gọi action một lần, nút bị khoá", async () => {
    let finish: () => void = () => {};
    vi.mocked(signOutAction).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await signOutFromMenu();
    const form = screen.getByRole("button", { name: /Đăng xuất|Đang đăng xuất/ }).closest("form");
    if (!form) throw new Error("thiếu form đăng xuất");

    // Hai lần submit cùng tick (trước khi `useFormStatus` kịp render `pending`): chặn bằng ref.
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("button", { name: "Đang đăng xuất…" })).toBeDisabled());
    expect(signOutAction).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(hardNavigate).toHaveBeenCalledTimes(1));
  });
});
