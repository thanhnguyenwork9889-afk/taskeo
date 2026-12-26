import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Space } from "@/shared/types/types";
import { API_SPACE, apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { renderInShell } from "@/test/render";
import { SpaceEditDialog } from "./space-edit-dialog";

// Sửa không gian ở chế độ configured (T029 · P7): PATCH qua `ApiWorkspaceProvider`, chỉ đóng khi
// thành công; lỗi API thì hộp thoại giữ nguyên (provider đã `notify`).

afterEach(() => {
  vi.unstubAllGlobals();
});

const SPACE = API_SPACE as Space;

function renderEdit() {
  const onClose = vi.fn();
  const result = renderInShell(<SpaceEditDialog space={SPACE} onClose={onClose} />, { isDemo: false, workspace: "api" });
  return { ...result, onClose };
}

async function rename(name: string) {
  const user = userEvent.setup();
  const input = await screen.findByRole("textbox", { name: /Tên không gian/ });
  await user.clear(input);
  await user.type(input, name);
  await user.click(screen.getByRole("button", { name: "Lưu" }));
}

describe("SpaceEditDialog · configured", () => {
  it("PATCH /api/spaces/s1 với tên mới → notify, đóng hộp thoại", async () => {
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces/s1" || init.method !== "PATCH") return undefined;
      const saved = { ...API_SPACE, name: "Sales" };
      db.spaces = [saved];
      return json({ data: saved, error: null });
    });
    const { onClose, notify } = renderEdit();

    await rename("Sales");

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.calls("PATCH", "/api/spaces/s1")).toEqual([{ name: "Sales" }]);
    expect(notify).toHaveBeenCalledWith("Đã lưu thay đổi không gian.");
  });

  it("PATCH bị 409 → notify câu lỗi API, hộp thoại còn mở với lỗi tại chỗ", async () => {
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1" && init.method === "PATCH" ? apiError("Tên không gian đã tồn tại", 409) : undefined,
    );
    const { onClose, notify } = renderEdit();

    await rename("Sales");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Tên không gian đã tồn tại"));
    expect(api.calls("PATCH", "/api/spaces/s1")).toHaveLength(1);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tên không gian đã tồn tại");
    expect(onClose).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalledWith("Đã lưu thay đổi không gian.");
  });

  it("dữ liệu tải lại khi hộp thoại đang mở → chỉ gửi trường đã sửa, không ghi đè bản mới (T132)", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1" && init.method === "PATCH" ? json({ data: API_SPACE, error: null }) : undefined,
    );
    const onClose = vi.fn();
    function Reloading() {
      const [current, setCurrent] = useState(SPACE);
      return (
        <>
          <button type="button" onClick={() => setCurrent({ ...SPACE, name: "Tên từ máy khác", color: "#16a34a" })}>
            Tải lại
          </button>
          <SpaceEditDialog space={current} onClose={onClose} />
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
    expect(api.calls("PATCH", "/api/spaces/s1")).toEqual([{ description: "Mô tả mới" }]);
  });
});
