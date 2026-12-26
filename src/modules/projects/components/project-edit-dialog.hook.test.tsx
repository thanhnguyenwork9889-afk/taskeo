import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/shared/types/types";
import { API_PROJECT, apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { renderInShell } from "@/test/render";
import { ProjectEditDialog } from "./project-edit-dialog";

// Sửa dự án ở chế độ configured (T029 · R10, R11): lỗi API định tuyến theo `status`, không so câu chữ.
// 409 trùng tên → gắn vào ô Tên (thêm vào toast của provider); lỗi API khác → chỉ toast.

afterEach(() => {
  vi.unstubAllGlobals();
});

const PROJECT = API_PROJECT as Project;

function renderEdit() {
  const onClose = vi.fn();
  const result = renderInShell(<ProjectEditDialog project={PROJECT} onClose={onClose} />, { isDemo: false, workspace: "api" });
  return { ...result, onClose };
}

async function rename(name: string) {
  const user = userEvent.setup();
  const input = await screen.findByRole("textbox", { name: /Tên dự án/ });
  await user.clear(input);
  await user.type(input, name);
  await user.click(screen.getByRole("button", { name: "Lưu" }));
  return input;
}

describe("ProjectEditDialog · configured", () => {
  it("PATCH bị 409 (câu chữ API khác câu của client) → lỗi ở ô Tên, hộp thoại còn mở", async () => {
    fakeWorkspaceApi((url, init) =>
      url === "/api/projects/p1" && init.method === "PATCH" ? apiError("Tên dự án đã tồn tại", 409) : undefined,
    );
    const { onClose, notify } = renderEdit();

    const input = await rename("Ra mắt 2");

    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    expect(input).toHaveAccessibleDescription("Tên dự án đã tồn tại");
    expect(notify).toHaveBeenCalledWith("Tên dự án đã tồn tại");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("PATCH bị 403 → chỉ toast, không lặp lỗi tại chỗ", async () => {
    fakeWorkspaceApi((url, init) => (url === "/api/projects/p1" && init.method === "PATCH" ? apiError("Không có quyền", 403) : undefined));
    const { onClose, notify } = renderEdit();

    const input = await rename("Ra mắt 2");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    await screen.findByRole("button", { name: "Lưu" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("dữ liệu tải lại khi hộp thoại đang mở → chỉ gửi trường đã sửa, không ghi đè bản mới (T132)", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/projects/p1" && init.method === "PATCH" ? json({ data: API_PROJECT, error: null }) : undefined,
    );
    const onClose = vi.fn();
    function Reloading() {
      const [current, setCurrent] = useState(PROJECT);
      return (
        <>
          <button type="button" onClick={() => setCurrent({ ...PROJECT, name: "Tên từ máy khác", status: "DONE" })}>
            Tải lại
          </button>
          <ProjectEditDialog project={current} onClose={onClose} />
        </>
      );
    }
    renderInShell(<Reloading />, { isDemo: false, workspace: "api" });

    await user.click(await screen.findByRole("button", { name: "Tải lại" }));
    const description = screen.getByRole("textbox", { name: "Mô tả" });
    await user.clear(description);
    await user.type(description, "Mô tả mới");
    await user.click(screen.getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.calls("PATCH", "/api/projects/p1")).toEqual([{ description: "Mô tả mới" }]);
  });
});
