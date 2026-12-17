import { afterEach, describe, expect, it, vi } from "vitest";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { API_FALLBACK_MESSAGE, ApiEnvelopeError } from "@/core/http/api-envelope";
import {
  SEARCH_FILE_LIMIT,
  fetchSearchFiles,
  fetchSearchProjects,
  fetchSearchSpaces,
  fetchSearchTasks,
} from "./search-api";
import { isApiTimeoutError, shouldRetryApiQuery } from "@/core/http/api-envelope";
import { API_READ_TIMEOUT_MS, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";

// Hàng dữ liệu như từng route thật trả (`data` của /api/tasks, /api/spaces, /api/projects là mảng
// trực tiếp; /api/files bọc trong `{ files }`).
const TASK: Record<string, unknown> = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "Bản nháp đầu",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};

const SPACE: Record<string, unknown> = {
  id: "s1",
  name: "Marketing",
  description: "Nhóm marketing",
  color: "#2563eb",
  tint: "#dbeafe",
  icon: "rocket",
  driveFolderId: null,
};

const PROJECT: Record<string, unknown> = {
  id: "p1",
  spaceId: "s1",
  name: "Ra mắt",
  description: "Chiến dịch ra mắt",
  status: "ACTIVE",
  dueDate: null,
};

const FILE: Record<string, unknown> = {
  id: "f1",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
  modifiedAt: "2026-11-27T08:00:00.000Z",
  spaceId: "s1",
  projectId: null,
  spaceName: "Marketing",
  projectName: null,
  shortcut: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

/** `fetch` treo tới khi signal nó nhận bị huỷ (như `fetch` thật). */
function stubHangingFetch() {
  const fake = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function rejection(promise: Promise<unknown>): Promise<ApiEnvelopeError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    return error as ApiEnvelopeError;
  }
  throw new Error("expected rejection");
}

type Fetcher = (signal?: AbortSignal) => Promise<unknown>;

const URL_CASES: [string, Fetcher, string, unknown][] = [
  ["fetchSearchTasks", fetchSearchTasks, "/api/tasks", { data: [], error: null }],
  ["fetchSearchSpaces", fetchSearchSpaces, "/api/spaces", { data: [], error: null }],
  ["fetchSearchProjects", fetchSearchProjects, "/api/projects", { data: [], error: null }],
  ["fetchSearchFiles", fetchSearchFiles, "/api/files?limit=100", { data: { files: [] }, error: null }],
];

describe("đường gọi của bốn nguồn tìm kiếm", () => {
  // Một vòng lặp phủ cả bốn hàm: URL, `Accept: application/json`, và
  // danh sách rỗng → `[]` (không ném). Thêm nguồn thứ năm mà quên dòng ở đây là thiếu phủ.
  it.each(URL_CASES)("%s gọi đúng URL kèm Accept, data rỗng → []", async (_name, fetcher, url, body) => {
    const fake = stubFetch(jsonResponse(body));
    await expect(fetcher()).resolves.toEqual([]);
    const [calledUrl, init] = fake.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(init?.headers).toMatchObject({ Accept: "application/json" });
  });

  it.each(URL_CASES)("%s: huỷ signal ngoài → fetch bị huỷ, ném lại lỗi abort gốc", async (_name, fetcher) => {
    const fake = stubHangingFetch();
    const controller = new AbortController();
    const result = fetcher(controller.signal);
    const passed = fake.mock.calls[0][1]?.signal;
    expect(passed?.aborted).toBe(false);
    controller.abort();
    expect(passed?.aborted).toBe(true);
    await expect(result).rejects.toBe(controller.signal.reason);
  });

  it("trần số file của hộp thoại là 100 (bằng FILE_LIST_MAX của route)", () => {
    expect(SEARCH_FILE_LIMIT).toBe(100);
  });
});

/** Các body sai hình dạng dựng từ một phần tử đúng của chính route đó. */
function malformedBodies(valid: Record<string, unknown>): [string, unknown][] {
  return [
    ["body không phải object", [valid]],
    ["body là null", null],
    ["data là null", { data: null, error: null }],
    ["data là object chứ không phải mảng", { data: { items: [valid] }, error: null }],
    ["phần tử null", { data: [null], error: null }],
    ["phần tử thiếu id", { data: [{ ...valid, id: undefined }], error: null }],
    ["id không phải chuỗi", { data: [{ ...valid, id: 7 }], error: null }],
    ["một phần tử sai giữa nhiều phần tử đúng", { data: [valid, { ...valid, id: 7 }, valid], error: null }],
  ];
}

describe.each<[string, Fetcher, Record<string, unknown>]>([
  ["fetchSearchTasks", fetchSearchTasks, TASK],
  ["fetchSearchSpaces", fetchSearchSpaces, SPACE],
  ["fetchSearchProjects", fetchSearchProjects, PROJECT],
])("%s sai hình dạng", (_name, fetcher, valid) => {
  it.each(malformedBodies(valid))("%s → lỗi", async (_label, body) => {
    stubFetch(jsonResponse(body));
    await rejection(fetcher());
  });
});

describe("fetchSearchTasks", () => {
  it("trả công việc đúng hình dạng và bỏ trường lạ", async () => {
    stubFetch(jsonResponse({ data: [{ ...TASK, userId: "u1" }], error: null }));
    await expect(fetchSearchTasks()).resolves.toEqual([TASK]);
  });

  it("title 300 ký tự vẫn qua (đường đọc không chặt hơn cột DB)", async () => {
    const title = "a".repeat(300);
    stubFetch(jsonResponse({ data: [{ ...TASK, title }], error: null }));
    const tasks = await fetchSearchTasks();
    expect(tasks[0].title).toBe(title);
  });

  it("title có khoảng trắng hai đầu giữ nguyên văn (không tự trim)", async () => {
    stubFetch(jsonResponse({ data: [{ ...TASK, title: "  Viết kế hoạch  " }], error: null }));
    const tasks = await fetchSearchTasks();
    expect(tasks[0].title).toBe("  Viết kế hoạch  ");
  });

  it("title rỗng vẫn qua", async () => {
    stubFetch(jsonResponse({ data: [{ ...TASK, title: "" }], error: null }));
    const tasks = await fetchSearchTasks();
    expect(tasks[0].title).toBe("");
  });

  it("description null / thiếu / sai kiểu → chuỗi rỗng", async () => {
    stubFetch(
      jsonResponse({
        data: [
          { ...TASK, description: null },
          { ...TASK, id: "t2", description: undefined },
          { ...TASK, id: "t3", description: 7 },
        ],
        error: null,
      }),
    );
    const tasks = await fetchSearchTasks();
    expect(tasks.map((task) => task.description)).toEqual(["", "", ""]);
  });

  it("title không phải chuỗi → lỗi", async () => {
    stubFetch(jsonResponse({ data: [{ ...TASK, title: 7 }], error: null }));
    await rejection(fetchSearchTasks());
  });
});

describe("fetchSearchSpaces / fetchSearchProjects", () => {
  it("không gian: chỉ giữ id / name / description", async () => {
    stubFetch(jsonResponse({ data: [SPACE], error: null }));
    await expect(fetchSearchSpaces()).resolves.toEqual([{ id: "s1", name: "Marketing", description: "Nhóm marketing" }]);
  });

  it("dự án: chỉ giữ id / name / description", async () => {
    stubFetch(jsonResponse({ data: [PROJECT], error: null }));
    await expect(fetchSearchProjects()).resolves.toEqual([
      { id: "p1", name: "Ra mắt", description: "Chiến dịch ra mắt" },
    ]);
  });

  it("name 300 ký tự và có khoảng trắng hai đầu vẫn qua nguyên văn", async () => {
    const name = `  ${"b".repeat(300)}  `;
    stubFetch(jsonResponse({ data: [{ ...SPACE, name }], error: null }));
    const spaces = await fetchSearchSpaces();
    expect(spaces[0].name).toBe(name);
  });

  it("description null / thiếu / sai kiểu → chuỗi rỗng", async () => {
    stubFetch(
      jsonResponse({
        data: [
          { ...PROJECT, description: null },
          { ...PROJECT, id: "p2", description: undefined },
          { ...PROJECT, id: "p3", description: 7 },
        ],
        error: null,
      }),
    );
    const projects = await fetchSearchProjects();
    expect(projects.map((project) => project.description)).toEqual(["", "", ""]);
  });

  it("name không phải chuỗi → lỗi", async () => {
    stubFetch(jsonResponse({ data: [{ ...SPACE, name: 7 }], error: null }));
    await rejection(fetchSearchSpaces());
  });
});

describe("fetchSearchFiles", () => {
  it("trả danh sách file từ data.files", async () => {
    stubFetch(jsonResponse({ data: { files: [FILE] }, error: null }));
    await expect(fetchSearchFiles()).resolves.toEqual([FILE]);
  });

  it("url không phải Drive → null (không hiện như liên kết)", async () => {
    stubFetch(jsonResponse({ data: { files: [{ ...FILE, url: "https://evil.example/x" }] }, error: null }));
    const files = await fetchSearchFiles();
    expect(files[0].url).toBeNull();
  });

  it.each([
    ["files không phải mảng", { data: { files: { f1: FILE } }, error: null }],
    ["thiếu files", { data: {}, error: null }],
    ["data là mảng", { data: [FILE], error: null }],
    ["phần tử null", { data: { files: [null] }, error: null }],
    ["phần tử thiếu id", { data: { files: [{ ...FILE, id: undefined }] }, error: null }],
    ["id không phải chuỗi", { data: { files: [{ ...FILE, id: 7 }] }, error: null }],
    ["kind lạ", { data: { files: [{ ...FILE, kind: "pdf" }] }, error: null }],
    ["một phần tử sai giữa nhiều phần tử đúng", { data: { files: [FILE, { ...FILE, id: 7 }, FILE] }, error: null }],
  ])("%s → lỗi", async (_label, body) => {
    stubFetch(jsonResponse(body));
    await rejection(fetchSearchFiles());
  });
});

describe("lỗi từ máy chủ", () => {
  it.each([
    [401, "Bạn cần đăng nhập"],
    [500, "Có lỗi xảy ra"],
    [503, "Chế độ demo"],
  ])("%i → giữ status và message của envelope", async (status, message) => {
    stubFetch(jsonResponse({ data: null, error: { message } }, status));
    const error = await rejection(fetchSearchTasks());
    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
  });

  it("403 chưa kết nối Drive giữ code để nhóm Tài liệu mời kết nối", async () => {
    stubFetch(
      jsonResponse({ data: null, error: { message: "Chưa kết nối", code: DRIVE_NOT_CONNECTED_CODE } }, 403),
    );
    const error = await rejection(fetchSearchFiles());
    expect(error.status).toBe(403);
    expect(error.code).toBe(DRIVE_NOT_CONNECTED_CODE);
  });

  it("body lỗi không phải JSON → câu mặc định", async () => {
    stubFetch(new Response("<html>502</html>", { status: 502 }));
    const error = await rejection(fetchSearchProjects());
    expect(error.status).toBe(502);
    expect(error.message).toBe(API_FALLBACK_MESSAGE);
  });

  it("JSON hỏng ở phản hồi 200 → lỗi kèm status", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    expect((await rejection(fetchSearchSpaces())).status).toBe(200);
  });

  it("huỷ giữa chừng → ném lại signal.reason", async () => {
    const controller = new AbortController();
    const reason = new DOMException("Hộp thoại đã đóng", "AbortError");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        controller.abort(reason);
        const response = { ok: true, status: 200, json: async () => Promise.reject(new TypeError("aborted")) };
        return response as unknown as Response;
      }),
    );
    await expect(fetchSearchTasks(controller.signal)).rejects.toBe(reason);
  });
});

/** `fetch` treo tới khi signal của nó abort, như trình duyệt: reject bằng `signal.reason`. */
function hangingFetch() {
  const fake = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

describe("tìm kiếm · hạn chờ (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["công việc", fetchSearchTasks, API_READ_TIMEOUT_MS],
    ["không gian", fetchSearchSpaces, API_READ_TIMEOUT_MS],
    ["dự án", fetchSearchProjects, API_READ_TIMEOUT_MS],
    ["tài liệu", fetchSearchFiles, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/files"]],
  ])("%s treo → quá hạn đúng hạn, không thử lại", async (_label, run, timeoutMs) => {
    vi.useFakeTimers();
    hangingFetch();
    let settled: unknown;
    void run().catch((reason: unknown) => {
      settled = reason;
    });
    await vi.advanceTimersByTimeAsync(timeoutMs - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(isApiTimeoutError(settled)).toBe(true);
    expect(shouldRetryApiQuery(0, settled)).toBe(false);
  });

  it("file: signal ngoài abort trước hạn → giữ lỗi abort gốc", async () => {
    hangingFetch();
    const controller = new AbortController();
    const result = fetchSearchFiles(controller.signal).catch((reason: unknown) => reason);
    controller.abort();
    expect(await result).toBe(controller.signal.reason);
  });
});
