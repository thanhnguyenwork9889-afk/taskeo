import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import { CreateDialog } from "./create-dialog";

// Hộp thoại tạo mới ở chế độ configured (T029 · P7): gọi `useWorkspaceActions()` của
// `ApiWorkspaceProvider`, chờ kết quả, chỉ đóng / điều hướng khi thành công. Tên `.hook.test.tsx`
// để không trùng tên gốc với một `.test.ts` (bẫy đuôi file, docs/07 "Hai tầng test").

vi.mock("next/navigation", () => nextNavigationMock());

// `create-dialog` → hộp thoại Drive → `drive-connect-prompt` import tĩnh server action.
vi.mock("@/server/auth/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const NEW_SPACE = {
  id: "s-new",
  name: "Cá nhân",
  description: "",
  color: "#7c3aed",
  tint: "#ede9fe",
  icon: "briefcase",
  driveFolderId: null,
};

function renderCreate(kind: "space" | "project") {
  const onClose = vi.fn();
  const request = kind === "space" ? { kind } : { kind, spaceId: "s1" };
  const result = renderInShell(<CreateDialog request={request} onClose={onClose} />, { isDemo: false, workspace: "api" });
  return { ...result, onClose };
}

describe("CreateDialog · configured", () => {
  it("tạo không gian → POST /api/spaces với tên, đóng hộp thoại, chuyển tới không gian mới", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces" || init.method !== "POST") return undefined;
      db.spaces = [...db.spaces, NEW_SPACE];
      return json({ data: NEW_SPACE, error: null }, 201);
    });
    const { onClose, router, notify } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "  Cá nhân ");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/spaces/s-new"));
    expect(api.calls("POST", "/api/spaces")).toEqual([expect.objectContaining({ name: "Cá nhân" })]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Đã tạo mới.");
  });

  it("tạo dự án bị 409 → notify câu lỗi của API, hộp thoại còn mở, không điều hướng", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1/projects" && init.method === "POST" ? apiError("Tên dự án đã tồn tại", 409) : undefined,
    );
    const { onClose, router, notify } = renderCreate("project");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Dự án mới");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Tên dự án đã tồn tại"));
    expect(api.calls("POST", "/api/spaces/s1/projects")).toEqual([{ name: "Dự án mới" }]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tên dự án đã tồn tại");
    expect(screen.getByRole("button", { name: "Tạo mới" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalledWith("Đã tạo mới.");
  });

  it("bấm Tạo mới hai lần khi đang gửi → chỉ một POST, nút hiện trạng thái đang tạo", async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces" && init.method === "POST" ? new Promise<Response>((resolve) => (release = resolve)) : undefined,
    );
    const { onClose } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Cá nhân");
    await user.dblClick(screen.getByRole("button", { name: "Tạo mới" }));
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("button", { name: "Đang tạo…" })).toBeDisabled();
    expect(api.calls("POST", "/api/spaces")).toHaveLength(1);

    release(json({ data: NEW_SPACE, error: null }, 201));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.calls("POST", "/api/spaces")).toHaveLength(1);
  });
});
