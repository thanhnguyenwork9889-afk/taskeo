import { hashKey } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldRetryApiQuery } from "./api-envelope";
import { driveFilesQueryKey } from "./query-keys";
import {
  SEARCH_STALE_TIME_MS,
  searchFilesQueryOptions,
  searchProjectsQueryOptions,
  searchQueryGates,
  searchSpacesQueryOptions,
  searchTasksQueryOptions,
  type SearchQueryGates,
} from "./search-query";
import * as searchQueryModule from "./search-query";

// Đây là chỗ trả nợ phát hiện review của T022: ở thẻ Hoạt động, `enabled: !isDemo` thành code chết
// vì không test nào khẳng định nó, nên xoá điều kiện demo mà cả bộ test vẫn xanh. Hộp thoại tìm
// kiếm có **hai** điều kiện phải chắn (demo và "chỉ tải khi đã mở") trên **bốn** nguồn, nên test ở
// đây đi theo hai hướng: bảng chân lý đủ 8 dòng cho hàm cổng, và một vòng lặp qua đúng danh sách
// các hàm options — thêm nguồn thứ năm mà quên nối cổng thì vòng lặp đỏ.

/** Hình dạng tối thiểu của một object tuỳ chọn TanStack Query mà test này cần đọc. */
interface SearchQueryOptionsLike {
  queryKey: readonly unknown[];
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>;
  staleTime: number;
  retry: typeof shouldRetryApiQuery;
  enabled: boolean;
}

type OptionsFactory = (input: { enabled: boolean }) => SearchQueryOptionsLike;

/** `[tên cổng, hàm options, URL route, body hợp lệ của route đó]` cho cả bốn nguồn. */
const QUERY_CASES: [keyof SearchQueryGates, OptionsFactory, string, unknown][] = [
  ["tasks", searchTasksQueryOptions, "/api/tasks", { data: [], error: null }],
  ["spaces", searchSpacesQueryOptions, "/api/spaces", { data: [], error: null }],
  ["projects", searchProjectsQueryOptions, "/api/projects", { data: [], error: null }],
  ["files", searchFilesQueryOptions, "/api/files?limit=100", { data: { files: [] }, error: null }],
];

const CONFIGURED_OPEN = { isDemo: false, open: true, driveConnected: true };

function stubFetch(body: unknown) {
  const fake = vi.fn(
    async () => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("searchQueryGates — bảng chân lý đủ 8 dòng", () => {
  // Demo không được gửi request nào, và không nguồn nào được tải trước khi hộp thoại mở. Hai điều
  // kiện nằm trong **cùng một hàm** để không thể quên một trong hai; bảng này là lá chắn của cả hai.
  it.each<[boolean, boolean, boolean, SearchQueryGates]>([
    [false, false, false, { tasks: false, spaces: false, projects: false, files: false }],
    [false, false, true, { tasks: false, spaces: false, projects: false, files: false }],
    [false, true, false, { tasks: true, spaces: true, projects: true, files: false }],
    [false, true, true, { tasks: true, spaces: true, projects: true, files: true }],
    [true, false, false, { tasks: false, spaces: false, projects: false, files: false }],
    [true, false, true, { tasks: false, spaces: false, projects: false, files: false }],
    [true, true, false, { tasks: false, spaces: false, projects: false, files: false }],
    [true, true, true, { tasks: false, spaces: false, projects: false, files: false }],
  ])("isDemo=%s open=%s driveConnected=%s", (isDemo, open, driveConnected, expected) => {
    expect(searchQueryGates({ isDemo, open, driveConnected })).toEqual(expected);
  });

  it("demo + đã mở → cả bốn cổng tắt (không một request nào)", () => {
    const gates = searchQueryGates({ isDemo: true, open: true, driveConnected: true });
    expect(Object.values(gates)).toEqual([false, false, false, false]);
    expect(Object.values(gates).some(Boolean)).toBe(false);
  });

  it("configured nhưng chưa mở → cả bốn cổng tắt (không nạp sẵn lúc vào app)", () => {
    const gates = searchQueryGates({ isDemo: false, open: false, driveConnected: true });
    expect(Object.values(gates).some(Boolean)).toBe(false);
  });

  it("configured + đã mở + chưa kết nối Drive → ba cổng bật, chỉ files tắt", () => {
    expect(searchQueryGates({ isDemo: false, open: true, driveConnected: false })).toEqual({
      tasks: true,
      spaces: true,
      projects: true,
      files: false,
    });
  });
});

describe("cổng phủ đúng từng hàm options", () => {
  // Nếu sau này thêm nguồn thứ năm (vd. sự kiện lịch) mà quên nối cổng, hai test dưới đỏ: một so
  // danh sách case với các khoá của `searchQueryGates`, một so với chính các export `*QueryOptions`
  // của module.
  it("danh sách case khớp đúng các khoá của searchQueryGates", () => {
    const gateKeys = Object.keys(searchQueryGates(CONFIGURED_OPEN)).sort();
    const caseKeys = QUERY_CASES.map(([key]) => key).sort();
    expect(caseKeys).toEqual(gateKeys);
    expect(QUERY_CASES).toHaveLength(gateKeys.length);
  });

  it("module không export hàm *QueryOptions nào ngoài bốn hàm trên", () => {
    const exported = Object.keys(searchQueryModule)
      .filter((name) => name.endsWith("QueryOptions"))
      .sort();
    expect(exported).toHaveLength(QUERY_CASES.length);
    expect(exported).toEqual(
      QUERY_CASES.map(([key]) => `search${key[0].toUpperCase()}${key.slice(1)}QueryOptions`).sort(),
    );
  });

  it.each(QUERY_CASES)("%s: cổng tắt → enabled false, cổng bật → enabled true", (key, factory) => {
    const off = searchQueryGates({ isDemo: true, open: true, driveConnected: true });
    expect(factory({ enabled: off[key] }).enabled).toBe(false);
    const closed = searchQueryGates({ isDemo: false, open: false, driveConnected: true });
    expect(factory({ enabled: closed[key] }).enabled).toBe(false);
    const on = searchQueryGates(CONFIGURED_OPEN);
    expect(factory({ enabled: on[key] }).enabled).toBe(true);
  });

  it.each(QUERY_CASES)("%s: chưa kết nối Drive thì chỉ nguồn files tắt", (key, factory) => {
    const gates = searchQueryGates({ isDemo: false, open: true, driveConnected: false });
    expect(factory({ enabled: gates[key] }).enabled).toBe(key !== "files");
  });
});

describe("tuỳ chọn chung của bốn nguồn", () => {
  it.each(QUERY_CASES)("%s: staleTime 60 s và retry là shouldRetryApiQuery", (_key, factory) => {
    const options = factory({ enabled: true });
    expect(SEARCH_STALE_TIME_MS).toBe(60_000);
    expect(options.staleTime).toBe(60_000);
    expect(options.retry).toBe(shouldRetryApiQuery);
  });

  it.each(QUERY_CASES)("%s: queryFn gọi đúng URL và truyền signal của TanStack", async (_key, factory, url, body) => {
    const fake = stubFetch(body);
    const controller = new AbortController();
    const { queryFn } = factory({ enabled: true });
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual([]);
    const [calledUrl, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(url);
    expect(init.signal).toBe(controller.signal);
  });
});

describe("queryKey không mang từ khoá người dùng gõ", () => {
  // Khoá mang từ khoá thì mỗi ký tự gõ là một khoá mới, tức một request mới, mà `/api/tasks` có
  // thể trả tới 2000 công việc. Lọc làm hoàn toàn trong bộ nhớ nên khoá phải cố định.
  // Từ khoá thật người dùng có thể gõ (một ký tự như "k" bị bỏ qua: nó là ký tự có thật trong
  // chuỗi khoá cố định `api-tasks`, nên không phân biệt được gì).
  const TYPED = ["kế", "kế h", "kế hoạch", "Marketing", "task-1", "'; drop", "files?q="];

  it.each(QUERY_CASES)("%s: khoá y nguyên ở hai thời điểm khác nhau", (_key, factory) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T08:00:00.000Z"));
    const first = factory({ enabled: true }).queryKey;
    vi.setSystemTime(new Date("2026-12-02T09:30:00.000Z"));
    const second = factory({ enabled: false }).queryKey;
    expect(hashKey(second)).toBe(hashKey(first));
  });

  it.each(QUERY_CASES)("%s: JSON.stringify(queryKey) không chứa chuỗi nào người dùng gõ", (_key, factory) => {
    const serialized = JSON.stringify(factory({ enabled: true }).queryKey);
    for (const typed of TYPED) expect(serialized).not.toContain(typed);
  });
});

describe("queryKey của từng nguồn", () => {
  it("tasks / spaces / projects dùng đúng khoá dùng chung", () => {
    expect(searchTasksQueryOptions({ enabled: true }).queryKey).toEqual(["api-tasks"]);
    expect(searchSpacesQueryOptions({ enabled: true }).queryKey).toEqual(["api-spaces"]);
    expect(searchProjectsQueryOptions({ enabled: true }).queryKey).toEqual(["api-projects"]);
  });

  // Chia chung một bản cache với trang `/docs` (`DOCS_LIMIT = 100`) là chủ ý: cùng `limit` thì
  // `GET /api/files?limit=100` chỉ chạy một lần. `query-keys.test.ts` đã chốt giá trị băm.
  it("files dùng đúng driveFilesQueryKey({ limit: 100 })", () => {
    const { queryKey } = searchFilesQueryOptions({ enabled: true });
    expect(hashKey(queryKey)).toBe(hashKey(driveFilesQueryKey({ limit: 100 })));
    expect(hashKey(queryKey)).toBe('["drive-files",{"limit":100}]');
  });
});
