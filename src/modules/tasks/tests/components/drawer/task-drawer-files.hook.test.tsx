import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PICKER_TOKEN_PATH } from "@/modules/docs/services/attach/attach-doc-api";
import { deferred, PICKER_TOKEN_BODY, resetFakePicker } from "@/test/fake-picker";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, type RenderInShellOptions } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { API_READ_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { DEMO_STATE, Drawer, openFilesTab, LINKED, LINKED_NO_URL, STORAGE_KEY, TASK_FILES_URL, driveFile, fakeServer, json } from "@/test/task-drawer";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/docs/services/attach/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));

beforeAll(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

afterEach(clearTaskDrafts);

const DRIVE_READY: RenderInShellOptions = { isDemo: false, workspace: "api", driveConnected: true };
const SELECT_NAME = "Liên kết tài liệu trong không gian";
const DRIVE_FILES_URL = (u: string) => u.startsWith("/api/files");

describe("TaskDrawer · configured · tài liệu liên kết", () => {
  it("hiện đủ file đã gắn: có url → liên kết mở tab mới an toàn, url null → chỉ chữ; ô chọn bỏ file đã gắn", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED, LINKED_NO_URL];
    server.db.driveFiles = [driveFile(LINKED.driveFileId, LINKED.name), driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    const link = await screen.findByRole("link", { name: LINKED.name });
    expect(link).toHaveAttribute("href", LINKED.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(LINKED_NO_URL.name)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: LINKED_NO_URL.name })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ })).toHaveTextContent("2");

    await screen.findByRole("option", { name: "Lịch nội dung" });
    const options = within(screen.getByLabelText(SELECT_NAME)).getAllByRole("option").map((o) => o.textContent);
    expect(options).not.toContain(LINKED.name);
    expect(server.calls("GET", (u) => u === "/api/files?spaceId=s1")).toHaveLength(1);
  });

  it("chọn file trong ô → đúng một POST { driveFileId }, file chuyển sang danh sách và rời ô chọn", async () => {
    const server = fakeServer(() => undefined);
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    const { notify } = renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await screen.findByRole("option", { name: "Lịch nội dung" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "drivefile_0003");

    await waitFor(() => expect(server.bodies("POST", TASK_FILES_URL)).toEqual([{ driveFileId: "drivefile_0003" }]));
    expect(await screen.findByRole("link", { name: "Lịch nội dung" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("option", { name: "Lịch nội dung" })).not.toBeInTheDocument());
    expect(notify).toHaveBeenCalledWith("Đã gắn “Lịch nội dung”");
    expect(server.bodies("POST", TASK_FILES_URL)).toHaveLength(1);
  });

  it("file đã gắn có lối tắt tới nó đã mất file gốc trong danh sách không gian → nhãn File gốc đã bị xoá, không còn liên kết", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED, LINKED_NO_URL];
    server.db.driveFiles = [
      { ...driveFile("shortcut_0009", "Lối tắt tới file đã xoá"), shortcut: true, url: LINKED.url, targetMissing: true },
    ];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await screen.findByText(LINKED.name);
    await screen.findByText("File gốc đã bị xoá");
    expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument();
    expect(screen.getAllByText("File gốc đã bị xoá")).toHaveLength(1);
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeEnabled();
  });

  it("lối tắt không suy được id đích vẫn có trong ô chọn; chọn thì POST bằng id của chính lối tắt", async () => {
    const server = fakeServer(() => undefined);
    // Lối tắt có url hỏng nên `driveTargetId` trả null: UI không loại, quyết định thuộc về server.
    server.db.driveFiles = [{ ...driveFile("shortcut_0007", "Lối tắt lạ"), shortcut: true, url: "https://example.invalid/x" }];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await screen.findByRole("option", { name: "Lối tắt lạ" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "shortcut_0007");

    await waitFor(() => expect(server.bodies("POST", TASK_FILES_URL)).toEqual([{ driveFileId: "shortcut_0007" }]));
  });

  it("bấm X → đúng một DELETE /api/tasks/t1/files/<id file đích>, file biến khỏi danh sách", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await userEvent.click(await screen.findByRole("button", { name: `Bỏ liên kết ${LINKED.name}` }));

    await waitFor(() => expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument());
    expect(server.calls("DELETE", () => true).map(([u]) => String(u))).toEqual([`${TASK_FILES_URL}/${LINKED.driveFileId}`]);
  });

  it("chưa kết nối Drive: vẫn xem và bỏ gắn được, có lời mời kết nối, không gọi GET /api/files", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED];
    renderInShell(<Drawer id="t1" />, { ...DRIVE_READY, driveConnected: false });
    await openFilesTab();

    expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kết nối Google Drive" })).toBeInTheDocument();
    expect(screen.queryByLabelText(SELECT_NAME)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chọn từ Google Drive" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` }));
    await waitFor(() => expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument());
    expect(server.calls("DELETE", () => true)).toHaveLength(1);
    expect(server.calls("GET", DRIVE_FILES_URL)).toHaveLength(0);
  });

  it("GET file của công việc 403 → khối lỗi tiếng Việt, Thử lại tải lại và hiện danh sách", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFilesStatus = 403;
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Zest Desk chưa có quyền với Google Drive");
    expect(alert).not.toHaveTextContent("lỗi kỹ thuật");

    server.db.taskFilesStatus = 200;
    server.db.taskFiles = [LINKED];
    await userEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));

    expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
    expect(server.calls("GET", (u) => u === TASK_FILES_URL)).toHaveLength(2);
  });

  it("GET file của công việc treo → quá hạn hiện khối lỗi + Thử lại, không kẹt khung chờ", async () => {
    const original = globalThis.setTimeout;
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms?: number) =>
      original(run, ms === API_READ_TIMEOUT_MS ? 0 : ms)) as typeof setTimeout);
    try {
      const server = fakeServer(() => undefined);
      const hanging = vi.fn((init: RequestInit) => {
        const { signal } = init;
        return new Promise<Response>((_, reject) => {
          if (!signal) return;
          if (signal.aborted) return reject(signal.reason);
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      });
      vi.stubGlobal("fetch", (input: RequestInfo | URL, init: RequestInit = {}) =>
        String(input) === TASK_FILES_URL && (init.method ?? "GET") === "GET" ? hanging(init) : server.fetchMock(input, init),
      );
      renderInShell(<Drawer id="t1" />, { ...DRIVE_READY, driveConnected: false });
      await openFilesTab();

      // Quá hạn phía client không thử lại → khối lỗi hiện ngay sau lần gọi đầu.
      const retry = await screen.findByRole("button", { name: "Thử lại" }, { timeout: 3000 });
      const alert = retry.closest("[role=alert]");
      expect(alert).toHaveTextContent("Tải tài liệu liên kết quá lâu. Thử lại sau giây lát.");
      expect(screen.queryByRole("status", { name: "Đang tải tài liệu" })).not.toBeInTheDocument();
      expect(hanging).toHaveBeenCalledTimes(1);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("Picker đang nạp / đang chọn → ô chọn và nút X khoá, section aria-busy", async () => {
    resetFakePicker();
    vi.stubGlobal("google", { picker: {} });
    const token = deferred<Response>();
    const server = fakeServer((url) => (url.startsWith(PICKER_TOKEN_PATH) ? token.promise : undefined));
    server.db.taskFiles = [LINKED];
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await screen.findByRole("option", { name: "Lịch nội dung" });
    const section = screen.getByRole("heading", { name: /Tài liệu liên kết/ }).closest("section");
    expect(section).not.toHaveAttribute("aria-busy");
    await userEvent.click(screen.getByRole("button", { name: "Chọn từ Google Drive" }));

    expect(await screen.findByRole("button", { name: "Đang mở Google Drive…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeEnabled();
    expect(screen.getByLabelText(SELECT_NAME)).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeDisabled();
    expect(section).toHaveAttribute("aria-busy", "true");

    token.resolve(json(PICKER_TOKEN_BODY));
    expect(await screen.findByRole("button", { name: "Đang chọn file trên Google Drive…" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Hủy" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(SELECT_NAME)).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeDisabled();
    expect(section).toHaveAttribute("aria-busy", "true");
  });

  it("đang gắn từ ô chọn → nút Chọn từ Google Drive khoá đến khi xong", async () => {
    const post = deferred<Response>();
    const server = fakeServer((url, init) => (url === TASK_FILES_URL && init.method === "POST" ? post.promise : undefined));
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    await screen.findByRole("option", { name: "Lịch nội dung" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "drivefile_0003");

    await waitFor(() => expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeDisabled());
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ }).closest("section")).toHaveAttribute("aria-busy", "true");
    post.resolve(json({ data: { file: { ...LINKED, driveFileId: "drivefile_0003", name: "Lịch nội dung" } }, error: null }, 201));
    await waitFor(() => expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeEnabled());
  });

  it("GET /api/files 403 → câu ngắn thay ô chọn, nút Chọn từ Google Drive vẫn bấm được", async () => {
    const server = fakeServer(() => undefined);
    server.db.driveFilesStatus = 403;
    renderInShell(<Drawer id="t1" />, DRIVE_READY);
    await openFilesTab();

    expect(await screen.findByText(/Không tải được danh sách tài liệu của không gian/)).toBeInTheDocument();
    expect(screen.queryByLabelText(SELECT_NAME)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeEnabled();
    expect(screen.queryByText(/lỗi kỹ thuật/)).not.toBeInTheDocument();
  });
});
