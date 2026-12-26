import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DRIVE_FILES_QUERY_KEY } from "@/shared/constants/query-keys";
import type { DriveFileItem } from "@/shared/types";
import { callsTo, deferred, errorResponse, jsonResponse, stubRoutes, type FetchHandler } from "@/test/fake-picker";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { ScopedDriveFiles } from "../../../components/files/scoped-drive-files";
import type { DriveFileScope } from "@/modules/docs/services/files/scoped-drive-files-state";

// Tên `.hook.test.tsx` để không trùng tên gốc với `scoped-drive-files-state.test.ts` (README, "Testing").

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const FILES_PATH = "/api/files";
const SPACE: DriveFileScope = { kind: "space", spaceId: "space-1" };
const PROJECT: DriveFileScope = { kind: "project", projectId: "project-1" };
const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "none" };

function driveFile(overrides: Partial<DriveFileItem>): DriveFileItem {
  return {
    id: "f1",
    name: "Kế hoạch quý",
    kind: "doc",
    url: "https://docs.google.com/document/d/f1/edit",
    modifiedAt: "2026-11-30T09:00:00.000Z",
    spaceId: "space-1",
    projectId: "project-1",
    spaceName: "Marketing",
    projectName: "Ra mắt",
    shortcut: false,
    ...overrides,
  };
}

const PLAN = driveFile({});
const LOOSE = driveFile({ id: "f2", name: "Ghi chú chung", kind: "sheet", projectId: null, projectName: null, shortcut: true, url: "https://docs.google.com/spreadsheets/d/f2/edit" });
const FILES = [PLAN, LOOSE];

function filesResponse(files: DriveFileItem[]): Response {
  return jsonResponse({ data: { files } });
}

function stubFiles(handler: FetchHandler = () => filesResponse(FILES)) {
  return stubRoutes({ [FILES_PATH]: handler });
}

function fileUrls(spy: ReturnType<typeof stubFiles>): string[] {
  return spy.mock.calls.map(([input]) => String(input)).filter((url) => url.startsWith(FILES_PATH));
}

function renderBlock(scope: DriveFileScope, options: RenderInShellOptions = {}) {
  const projectId = scope.kind === "project" ? scope.projectId : undefined;
  return renderSuspendedInShell(
    <>
      <ScopedDriveFiles scope={scope} spaceId="space-1" projectId={projectId} layout={projectId ? "aside" : "panel"} />
    </>,
    { ...CONFIGURED, ...options },
  );
}

describe("ScopedDriveFiles · phân trang", () => {
  function fullPage(prefix: string, firstDay: number): DriveFileItem[] {
    return Array.from({ length: 100 }, (_, index) =>
      driveFile({
        id: `${prefix}${index}`,
        name: `${prefix} tài liệu ${index}`,
        url: `https://docs.google.com/document/d/${prefix}${index}/edit`,
        modifiedAt: new Date(Date.UTC(2026, 11, firstDay, 23, 59, 59 - (index % 60), 0) - Math.floor(index / 60) * 3_600_000).toISOString(),
      }),
    );
  }

  it("trang đầy 100 file → có nút Tải thêm; bấm gửi before = modifiedAt của file cuối và nối trang sau", async () => {
    const first = fullPage("a", 20);
    const second = [driveFile({ id: "b0", name: "Tài liệu cũ nhất", modifiedAt: "2026-01-01T00:00:00.000Z" })];
    const spy = stubFiles((input) =>
      String(input).includes("before=") ? filesResponse(second) : filesResponse(first),
    );
    await renderBlock(SPACE);

    await screen.findByRole("link", { name: /a tài liệu 0/ });
    await userEvent.click(screen.getByRole("button", { name: "Tải thêm" }));

    expect(await screen.findByRole("link", { name: /Tài liệu cũ nhất/ })).toBeInTheDocument();
    const urls = fileUrls(spy);
    expect(urls).toHaveLength(2);
    const cursor = new URL(urls[1], "http://localhost").searchParams.get("before");
    expect(cursor).toBe(first[first.length - 1].modifiedAt);
    expect(screen.getByRole("link", { name: /a tài liệu 0/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tải thêm" })).not.toBeInTheDocument();
  });

  it("trang chưa đầy → không có nút Tải thêm", async () => {
    stubFiles();
    await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Kế hoạch quý/ });
    expect(screen.queryByRole("button", { name: /Tải thêm/ })).not.toBeInTheDocument();
  });

  it("tải trang sau lỗi → hiện câu lỗi, danh sách đã có giữ nguyên, bấm lại được", async () => {
    const first = fullPage("a", 20);
    let fail = true;
    stubFiles((input) => {
      if (!String(input).includes("before=")) return filesResponse(first);
      if (fail) return new Response(JSON.stringify({ data: null, error: { message: "Lỗi máy chủ" } }), { status: 500 });
      return filesResponse([driveFile({ id: "b0", name: "Tài liệu muộn" })]);
    });
    await renderBlock(SPACE);

    await screen.findByRole("link", { name: /a tài liệu 0/ });
    await userEvent.click(screen.getByRole("button", { name: "Tải thêm" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải thêm được");
    expect(screen.getByRole("link", { name: /a tài liệu 0/ })).toBeInTheDocument();

    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Tải thêm" }));
    expect(await screen.findByRole("link", { name: /Tài liệu muộn/ })).toBeInTheDocument();
  });
});

describe("ScopedDriveFiles · URL và danh sách", () => {
  it("phạm vi không gian → GET /api/files?spaceId=space-1&limit=100, dòng phụ là tên dự án / 'Không gắn dự án'", async () => {
    const spy = stubFiles();
    await renderBlock(SPACE);

    const link = await screen.findByRole("link", { name: /Kế hoạch quý/ });
    expect(fileUrls(spy)).toEqual(["/api/files?spaceId=space-1&limit=100"]);
    expect(link).toHaveAttribute("href", PLAN.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(within(link).getByText("Ra mắt")).toBeInTheDocument();
    const loose = screen.getByRole("link", { name: /Ghi chú chung/ });
    expect(within(loose).getByText("Không gắn dự án")).toBeInTheDocument();
    expect(screen.queryByText("Ra mắt · Marketing")).not.toBeInTheDocument();
  });

  it("phạm vi dự án → GET /api/files?projectId=project-1&limit=100, dòng phụ 'Tài liệu Drive' / 'Gắn từ Drive'", async () => {
    const spy = stubFiles();
    await renderBlock(PROJECT);

    const plan = await screen.findByRole("link", { name: /Kế hoạch quý/ });
    expect(fileUrls(spy)).toEqual(["/api/files?projectId=project-1&limit=100"]);
    expect(within(plan).getByText("Tài liệu Drive")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Ghi chú chung/ })).getByText("Gắn từ Drive")).toBeInTheDocument();
  });

  it("ô tìm kiếm lọc theo tên file", async () => {
    stubFiles();
    await renderBlock(SPACE, { query: "ghi chú" });

    expect(await screen.findByRole("link", { name: /Ghi chú chung/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Kế hoạch quý/ })).not.toBeInTheDocument();
  });
});

describe("ScopedDriveFiles · trạng thái", () => {
  it("chưa kết nối Drive theo phiên → lời mời, không gọi API", async () => {
    const spy = stubFiles();
    await renderBlock(SPACE, { driveConnected: false });

    expect(await screen.findByText("Kết nối Google Drive để xem tài liệu")).toBeInTheDocument();
    expect(fileUrls(spy)).toHaveLength(0);
  });

  it("API trả 403 drive_not_connected → lời mời kết nối", async () => {
    stubFiles(() => errorResponse(403, "drive_not_connected"));
    await renderBlock(SPACE);

    expect(await screen.findByText("Kết nối Google Drive để xem tài liệu")).toBeInTheDocument();
  });

  it("đang tải → khung chờ", async () => {
    stubFiles(() => new Promise<Response>(() => undefined));
    await renderBlock(SPACE);

    expect(await screen.findByRole("status", { name: "Đang tải tài liệu" })).toBeInTheDocument();
  });

  it("401 → câu hết phiên", async () => {
    stubFiles(() => errorResponse(401, "unauthorized"));
    await renderBlock(SPACE);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Phiên đăng nhập đã hết hạn");
    expect(within(alert).queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  it("lỗi máy chủ → Thử lại gọi lại API rồi hiện danh sách", async () => {
    let calls = 0;
    const spy = stubFiles(() => {
      calls += 1;
      return calls === 1 ? jsonResponse({ error: { message: "lỗi", code: "drive_error" } }, 502) : filesResponse(FILES);
    });
    await renderBlock(SPACE);

    await userEvent.click(await screen.findByRole("button", { name: "Thử lại" }));

    expect(await screen.findByRole("link", { name: /Kế hoạch quý/ })).toBeInTheDocument();
    expect(fileUrls(spy)).toHaveLength(2);
  });

  it("rỗng, không tìm kiếm → mời tạo / gắn theo phạm vi không gian", async () => {
    stubFiles(() => filesResponse([]));
    await renderBlock(SPACE);

    expect(await screen.findByText("Chưa có tài liệu trong không gian này")).toBeInTheDocument();
  });

  it("rỗng, phạm vi dự án → câu riêng cho dự án", async () => {
    stubFiles(() => filesResponse([]));
    await renderBlock(PROJECT);

    expect(await screen.findByText("Chưa có tài liệu trong dự án")).toBeInTheDocument();
  });

  it("có file nhưng không khớp tìm kiếm → 'Không có tài liệu khớp tìm kiếm'", async () => {
    stubFiles();
    await renderBlock(SPACE, { query: "zzz" });

    expect(await screen.findByText("Không có tài liệu khớp tìm kiếm")).toBeInTheDocument();
    expect(screen.queryByText("Chưa có tài liệu trong không gian này")).not.toBeInTheDocument();
  });
});

describe("ScopedDriveFiles · nút Tạo / Gắn", () => {
  it("phạm vi không gian → openCreate doc / attach với spaceId, không projectId", async () => {
    stubFiles();
    const { openCreate } = await renderBlock(SPACE);

    await userEvent.click(screen.getByRole("button", { name: "Tạo tài liệu" }));
    await userEvent.click(await screen.findByRole("button", { name: "Gắn file từ Drive" }));

    expect(openCreate.mock.calls.map(([request]) => request)).toEqual([
      { kind: "doc", spaceId: "space-1", projectId: undefined },
      { kind: "attach", spaceId: "space-1", projectId: undefined },
    ]);
  });

  it("phạm vi dự án → openCreate doc / attach kèm projectId", async () => {
    stubFiles();
    const { openCreate } = await renderBlock(PROJECT);

    await userEvent.click(screen.getByRole("button", { name: "Tạo tài liệu" }));
    await userEvent.click(await screen.findByRole("button", { name: "Gắn file từ Drive" }));

    expect(openCreate).toHaveBeenNthCalledWith(1, { kind: "doc", spaceId: "space-1", projectId: "project-1" });
    expect(openCreate).toHaveBeenNthCalledWith(2, { kind: "attach", spaceId: "space-1", projectId: "project-1" });
  });
});

describe("ScopedDriveFiles · làm mới", () => {
  it("invalidate DRIVE_FILES_QUERY_KEY → gọi lại API, hiện file mới", async () => {
    const later = deferred<Response>();
    let calls = 0;
    const spy = stubFiles(() => {
      calls += 1;
      return calls === 1 ? filesResponse([PLAN]) : later.promise;
    });
    const { queryClient } = await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Kế hoạch quý/ });

    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: DRIVE_FILES_QUERY_KEY });
    });
    await waitFor(() => expect(fileUrls(spy)).toHaveLength(2));
    await act(async () => later.resolve(filesResponse([PLAN, LOOSE])));

    expect(await screen.findByRole("link", { name: /Ghi chú chung/ })).toBeInTheDocument();
  });
});

describe("ScopedDriveFiles · bỏ gắn lối tắt", () => {
  const SHORTCUT_PATH = `${FILES_PATH}/${LOOSE.id}`;
  const unlinkButton = (name: string) => screen.queryByRole("button", { name: `Bỏ gắn ${name}` });

  function stubUnlink(deleteHandler: FetchHandler, listHandler: FetchHandler = () => filesResponse(FILES)) {
    return stubFiles((url, init) => (init?.method === "DELETE" ? deleteHandler(url, init) : listHandler(url, init)));
  }

  const deletes = (spy: ReturnType<typeof stubFiles>) =>
    spy.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([input]) => String(input));
  const lists = (spy: ReturnType<typeof stubFiles>) => callsTo(spy, FILES_PATH).filter((init) => init?.method !== "DELETE");

  it("lối tắt có nút Bỏ gắn (title 'Bỏ gắn'), file thường không có; nút không nằm trong liên kết", async () => {
    stubFiles();
    await renderBlock(SPACE);

    await screen.findByRole("link", { name: /Kế hoạch quý/ });
    const button = unlinkButton(LOOSE.name);
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("title", "Bỏ gắn");
    expect(button?.closest("a")).toBeNull();
    expect(unlinkButton(PLAN.name)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ghi chú chung/ })).toHaveAttribute("href", LOOSE.url);
  });

  it("bấm → DELETE đúng id, nút khoá đến khi danh sách tải lại xong; xong → toast, dòng biến mất", async () => {
    const pending = deferred<Response>();
    const refetch = deferred<Response>();
    let listCalls = 0;
    const spy = stubUnlink(
      () => pending.promise,
      () => {
        listCalls += 1;
        return listCalls === 1 ? filesResponse(FILES) : refetch.promise;
      },
    );
    const { notify } = await renderBlock(PROJECT);
    await screen.findByRole("link", { name: /Ghi chú chung/ });

    await userEvent.click(unlinkButton(LOOSE.name)!);

    expect(deletes(spy)).toEqual([SHORTCUT_PATH]);
    await waitFor(() => expect(unlinkButton(LOOSE.name)).toBeDisabled());
    expect(lists(spy)).toHaveLength(1);
    await act(async () => pending.resolve(jsonResponse({ data: { id: LOOSE.id }, error: null })));

    await waitFor(() => expect(notify).toHaveBeenCalledWith(`Đã bỏ gắn “${LOOSE.name}”`));
    await waitFor(() => expect(lists(spy)).toHaveLength(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(unlinkButton(LOOSE.name)).toBeDisabled();

    await act(async () => refetch.resolve(filesResponse([PLAN])));
    await waitFor(() => expect(screen.queryByRole("link", { name: /Ghi chú chung/ })).not.toBeInTheDocument());
    expect(unlinkButton(LOOSE.name)).not.toBeInTheDocument();
  });

  it("chỉ khoá nút của dòng đang gửi", async () => {
    const second = driveFile({ id: "f3", name: "Lối tắt khác", shortcut: true, url: "https://docs.google.com/document/d/f3/edit" });
    stubUnlink(() => new Promise<Response>(() => undefined), () => filesResponse([PLAN, LOOSE, second]));
    await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Lối tắt khác/ });

    await userEvent.click(unlinkButton(LOOSE.name)!);

    await waitFor(() => expect(unlinkButton(LOOSE.name)).toBeDisabled());
    expect(unlinkButton(second.name)).toBeEnabled();
  });

  it("403 drive_not_connected → toast chưa kết nối, không gọi lại danh sách", async () => {
    const spy = stubUnlink(() => errorResponse(403, "drive_not_connected"));
    const { notify } = await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Ghi chú chung/ });

    await userEvent.click(unlinkButton(LOOSE.name)!);

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Bạn chưa kết nối Google Drive"));
    expect(lists(spy)).toHaveLength(1);
    expect(unlinkButton(LOOSE.name)).toBeEnabled();
  });

  it("404 → toast 'đã được bỏ gắn trước đó' và vẫn gọi lại danh sách", async () => {
    const spy = stubUnlink(() => jsonResponse({ data: null, error: { message: "x", code: "not_found" } }, 404));
    const { notify } = await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Ghi chú chung/ });

    await userEvent.click(unlinkButton(LOOSE.name)!);

    await waitFor(() => expect(notify).toHaveBeenCalledWith("File này đã được bỏ gắn trước đó"));
    await waitFor(() => expect(lists(spy)).toHaveLength(2));
  });

  it("targetMissing → nhãn 'File gốc đã bị xoá' (có title), không có liên kết, vẫn có nút Bỏ gắn", async () => {
    const broken = { ...LOOSE, targetMissing: true };
    stubFiles(() => filesResponse([PLAN, broken]));
    await renderBlock(SPACE);
    await screen.findByRole("link", { name: /Kế hoạch quý/ });

    const badge = screen.getByText("File gốc đã bị xoá");
    expect(badge).toHaveAttribute("title", expect.stringContaining("File gốc trên Drive đã bị xoá"));
    expect(screen.queryByText("Đã gắn")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ghi chú chung/ })).not.toBeInTheDocument();
    expect(badge.closest("a")).toBeNull();
    expect(document.querySelector(`a[href="${LOOSE.url}"]`)).toBeNull();
    expect(unlinkButton(LOOSE.name)).toBeInTheDocument();
  });

  it("lối tắt bình thường vẫn có nhãn 'Đã gắn'", async () => {
    stubFiles();
    await renderBlock(SPACE);
    const link = await screen.findByRole("link", { name: /Ghi chú chung/ });
    expect(within(link).getByText("Đã gắn")).toBeInTheDocument();
  });

  it("demo → không có nút Bỏ gắn, không gọi API", async () => {
    const spy = stubFiles();
    await renderBlock(SPACE, { isDemo: true });

    expect(screen.getByRole("button", { name: "Tạo tài liệu" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Bỏ gắn/ })).not.toBeInTheDocument();
    expect(fileUrls(spy)).toHaveLength(0);
    expect(deletes(spy)).toHaveLength(0);
  });
});
