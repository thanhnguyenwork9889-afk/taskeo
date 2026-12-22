import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_WRITE_TIMEOUT_MESSAGE, WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { toISODate } from "@/shared/utils/dates";
import { expireAtOnce, hangUntilAbort } from "@/test/expire-at-once";
import { RENDER_NOW, renderInShell } from "@/test/render";
import { MyTasksCard } from "./my-tasks-card";

// Form "Thêm nhanh" của thẻ Công việc của tôi ở configured (T029 · P6): POST /api/tasks, chờ kết
// quả, chỉ xoá ô nhập khi thành công; đang gửi thì Enter lần nữa không gửi thêm. Lỗi ghi → `notify`
// (provider), ô nhập giữ nguyên chữ để người dùng thử lại. Đường lỗi chỉ dùng 4xx.
// Tên `.hook.test.tsx`: docs/07 "Hai tầng test".

const SPACE = { id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null };
const CREATED = {
  id: "t-new",
  spaceId: "s1",
  projectId: null,
  title: "Gọi khách hàng",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: toISODate(RENDER_NOW),
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** GET 4 route workspace; POST /api/tasks trả `postResponse()` (có thể treo bằng promise). */
function fakeServer(postResponse: (init: RequestInit) => Promise<Response>) {
  const tasks: unknown[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (method === "GET" && url === "/api/spaces") return json({ data: [SPACE], error: null });
    if (method === "GET" && url === "/api/tasks") return json({ data: tasks, error: null });
    if (method === "GET") return json({ data: [], error: null });
    if (method === "POST" && url === "/api/tasks") {
      const response = await postResponse(init);
      if (response.ok) tasks.push(CREATED);
      return response;
    }
    throw new Error(`Không có route giả cho ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const posts = () =>
    fetchMock.mock.calls.filter(([u, i]) => i?.method === "POST" && String(u) === "/api/tasks").map(([, i]) => JSON.parse(String(i?.body)) as unknown);
  return { posts };
}

const INPUT_LABEL = "Thêm nhanh công việc mới, nhấn Enter để lưu";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MyTasksCard · thêm nhanh ở configured", () => {
  it("POST /api/tasks đúng body; ô nhập chỉ xoá sau khi server trả thành công, không gửi hai lần", async () => {
    let resolvePost: (response: Response) => void = () => {};
    const server = fakeServer(() => new Promise<Response>((resolve) => (resolvePost = resolve)));
    renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText(INPUT_LABEL);
    await userEvent.type(input, "Gọi khách hàng{Enter}");
    await waitFor(() => expect(server.posts()).toHaveLength(1));
    expect(server.posts()[0]).toEqual({ title: "Gọi khách hàng", spaceId: "s1", dueDate: toISODate(RENDER_NOW) });

    // POST còn treo: chữ vẫn còn, Enter lần nữa không gửi thêm.
    expect(input).toHaveValue("Gọi khách hàng");
    await userEvent.type(input, "{Enter}");
    expect(server.posts()).toHaveLength(1);

    resolvePost(json({ data: CREATED, error: null }, 201));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(await screen.findByText("Gọi khách hàng")).toBeInTheDocument();
  });

  it("chỉ gõ khoảng trắng rồi Enter → báo lỗi dưới ô, không gửi; gõ tiếp thì lỗi tắt (T130)", async () => {
    const server = fakeServer(async () => json({ data: CREATED, error: null }, 201));
    renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText(INPUT_LABEL);
    await userEvent.type(input, "   {Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Tên không được để trống.");
    expect(input).toHaveAccessibleDescription("Tên không được để trống.");
    expect(input).toBeInvalid();
    expect(server.posts()).toHaveLength(0);

    await userEvent.type(input, "a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).toBeValid();
  });

  it("POST 409 → notify, ô nhập giữ nguyên chữ", async () => {
    fakeServer(async () => json({ data: null, error: { message: "Trùng công việc", code: "conflict" } }, 409));
    const { notify } = renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText(INPUT_LABEL);
    await userEvent.type(input, "Gọi khách hàng{Enter}");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Trùng công việc"));
    expect(input).toHaveValue("Gọi khách hàng");
  });

  it("POST 403 → chỉ toast, không có dòng lỗi tại chỗ", async () => {
    fakeServer(async () => json({ data: null, error: { message: "Không có quyền" } }, 403));
    const { notify } = renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText(INPUT_LABEL);
    await userEvent.type(input, "Gọi khách hàng{Enter}");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("POST quá hạn → dòng lỗi 'có thể đã được lưu' gắn với ô nhập, giữ chữ, tới khi người dùng sửa ô", async () => {
    fakeServer(hangUntilAbort);
    renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });
    const input = await screen.findByLabelText(INPUT_LABEL);
    expireAtOnce(WORKSPACE_WRITE_TIMEOUT_MS);

    await userEvent.type(input, "Gọi khách hàng{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(API_WRITE_TIMEOUT_MESSAGE);
    expect(input).toHaveValue("Gọi khách hàng");
    expect(input).toHaveAccessibleDescription(API_WRITE_TIMEOUT_MESSAGE);

    await userEvent.type(input, "!");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).not.toHaveAccessibleDescription();
    expect(input).toHaveValue("Gọi khách hàng!");
  });

  it("gửi lại sau quá hạn → dòng lỗi mất khi đang gửi, thành công thì xoá ô nhập", async () => {
    let attempts = 0;
    let resolvePost: (response: Response) => void = () => {};
    fakeServer((init) => ((attempts += 1) === 1 ? hangUntilAbort(init) : new Promise((resolve) => (resolvePost = resolve))));
    renderInShell(<MyTasksCard />, { isDemo: false, workspace: "api" });
    const input = await screen.findByLabelText(INPUT_LABEL);
    expireAtOnce(WORKSPACE_WRITE_TIMEOUT_MS);
    await userEvent.type(input, "Gọi khách hàng{Enter}");
    await screen.findByRole("alert");
    vi.restoreAllMocks();

    await userEvent.type(input, "{Enter}");

    await waitFor(() => expect(attempts).toBe(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    resolvePost(json({ data: CREATED, error: null }, 201));
    await waitFor(() => expect(input).toHaveValue(""));
  });
});
