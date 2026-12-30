import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspace } from "@/modules/workspace";
import { clearTextDrafts } from "@/shared/utils/text-drafts";
import { API_PROJECT, apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { renderInShell } from "@/test/render";
import { findEditor, typeInEditor } from "@/test/rich-text";
import { ProjectDescription } from "../../components/project-description";

beforeEach(() => clearTextDrafts());
afterEach(() => vi.unstubAllGlobals());

const URL = "/api/projects/p1";

function Page() {
  const project = useWorkspace().projects.find((item) => item.id === "p1");
  return project ? <ProjectDescription project={project} /> : null;
}

function renderPage(driveConnected = false) {
  return renderInShell(<Page />, { isDemo: false, workspace: "api", driveConnected });
}

describe("ProjectDescription", () => {
  it("sửa tại chỗ rồi rời ô → PATCH chỉ mô tả", async () => {
    const api = fakeWorkspaceApi((url, init) => (url === URL && init.method === "PATCH" ? json({ data: { ...API_PROJECT, ...JSON.parse(String(init.body)) }, error: null }) : undefined));
    renderPage();
    const editor = await findEditor();
    await typeInEditor(editor, " mới");
    await userEvent.tab();
    await waitFor(() => expect(api.calls("PATCH", URL)).toEqual([{ description: `${API_PROJECT.description} mới`.trim() }]));
  });

  it("server lỗi → giữ chữ, mời Thử lại", async () => {
    fakeWorkspaceApi((url, init) => (url === URL && init.method === "PATCH" ? apiError("lỗi", 500) : undefined));
    renderPage();
    const editor = await findEditor();
    await typeInEditor(editor, " chưa lưu");
    await userEvent.tab();
    expect(await screen.findByRole("button", { name: "Thử lại" }, { timeout: 4000 })).toBeInTheDocument();
    expect(editor).toHaveTextContent("chưa lưu");
  });

  it.each([
    [false, "Kết nối Google Drive để chèn hình vào mô tả."],
    [true, "Chèn hình"],
  ])("Drive đã kết nối: %s → nút hình ghi %j", async (connected, title) => {
    fakeWorkspaceApi(() => undefined);
    renderPage(connected);
    await findEditor();
    expect(screen.getByRole("button", { name: "Chèn hình" })).toHaveAttribute("title", title);
  });
});
