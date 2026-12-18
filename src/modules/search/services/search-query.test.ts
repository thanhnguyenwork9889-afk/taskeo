import { hashKey } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldRetryApiQuery } from "@/core/http/api-envelope";
import { API_TASKS_QUERY_KEY, WORKSPACE_QUERY_KEYS, driveFilesQueryKey } from "@/shared/constants/query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_QUERY_KEY_PREFIX,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_STALE_TIME_MS,
  SEARCH_TASKS_QUERY_KEY,
  searchFilesQueryOptions,
  searchProjectsQueryOptions,
  searchQueryGates,
  searchQueryPlan,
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

/** `[tên cổng, hàm options, URL route, body hợp lệ, khoá riêng của nguồn]` cho cả bốn nguồn. */
const QUERY_CASES: [keyof SearchQueryGates, OptionsFactory, string, unknown, readonly unknown[]][] = [
  ["tasks", searchTasksQueryOptions, "/api/tasks", { data: [], error: null }, SEARCH_TASKS_QUERY_KEY],
  ["spaces", searchSpacesQueryOptions, "/api/spaces", { data: [], error: null }, SEARCH_SPACES_QUERY_KEY],
  ["projects", searchProjectsQueryOptions, "/api/projects", { data: [], error: null }, SEARCH_PROJECTS_QUERY_KEY],
  [
    "files",
    searchFilesQueryOptions,
    "/api/files?limit=100",
    { data: { files: [] }, error: null },
    SEARCH_FILES_QUERY_KEY,
  ],
];

/**
 * Khoá của **bên khác** đang nằm trong repo. Từ T029 khoá của thẻ Hoạt động (`API_TASKS_QUERY_KEY`)
 * nằm ở `./query-keys` nên import thẳng, không còn phải viết tay giá trị.
 */
const FOREIGN_KEYS: [string, readonly unknown[]][] = [
  ["thẻ Hoạt động — GET /api/tasks", [...API_TASKS_QUERY_KEY]],
  ["workspace — GET /api/spaces", [...WORKSPACE_QUERY_KEYS.spaces]],
  ["workspace — GET /api/projects", [...WORKSPACE_QUERY_KEYS.projects]],
  ["trang /docs — GET /api/files?limit=100", driveFilesQueryKey({ kind: undefined, limit: 100 })],
  ["thẻ Tài liệu gần đây — GET /api/files?limit=20", driveFilesQueryKey({ limit: 20 })],
];

/** `a` là tiền tố của `b`? (invalidate / so khoá của TanStack chạy theo tiền tố). */
function isPrefixOf(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length <= b.length && a.every((part, index) => JSON.stringify(part) === JSON.stringify(b[index]));
}

/** Bộ cổng mà mọi cờ bằng `rest`, trừ `flag` bằng `value`. */
function gatesWith(flag: keyof SearchQueryGates, value: boolean, rest: boolean): SearchQueryGates {
  const gates: SearchQueryGates = { tasks: rest, spaces: rest, projects: rest, files: rest };
  gates[flag] = value;
  return gates;
}

const CONFIGURED_OPEN = { isDemo: false, open: true, driveConnected: true };

function stubFetch(body: unknown) {
  const fake = vi.fn(
    async () => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }),
  );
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

  it.each(QUERY_CASES)("%s: queryFn gọi đúng URL", async (_key, factory, url, body) => {
    const fake = stubFetch(body);
    const { queryFn } = factory({ enabled: true });
    await expect(queryFn({ signal: new AbortController().signal })).resolves.toEqual([]);
    const [calledUrl] = fake.mock.calls[0] as unknown as [string];
    expect(calledUrl).toBe(url);
  });

  it.each(QUERY_CASES)("%s: TanStack huỷ signal → fetch bị huỷ, ném lại lỗi abort gốc", async (_key, factory) => {
    const fake = stubHangingFetch();
    const controller = new AbortController();
    const result = factory({ enabled: true }).queryFn({ signal: controller.signal });
    const passed = fake.mock.calls[0][1]?.signal;
    expect(passed?.aborted).toBe(false);
    controller.abort();
    expect(passed?.aborted).toBe(true);
    await expect(result).rejects.toBe(controller.signal.reason);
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
  it.each(QUERY_CASES)("%s: dùng đúng khoá riêng của nguồn đó", (_key, factory, _url, _body, expectedKey) => {
    expect(factory({ enabled: true }).queryKey).toEqual([...expectedKey]);
  });

  it("cả bốn khoá nằm dưới tiền tố ['search'] và khác nhau từng đôi", () => {
    const keys = QUERY_CASES.map(([, , , , key]) => key);
    for (const key of keys) expect(isPrefixOf([...SEARCH_QUERY_KEY_PREFIX], key)).toBe(true);
    expect(new Set(keys.map((key) => hashKey(key))).size).toBe(keys.length);
  });
});

// Lá chắn của phát hiện review R1: bản đầu của T023 **chia** khoá với thẻ Hoạt động và trang
// `/docs`, và test cũ ở đây còn khẳng định sự trùng đó là chủ ý. Nó là bug: một khoá chỉ giữ được
// một bản options, nên hai bên khác `queryFn` / `retry` / lớp lỗi thì `instanceof` của cả hai phía
// bắt chéo thành `false`. Nay khẳng định điều ngược lại — khoá hộp thoại phải **không đụng** khoá
// nào khác, kể cả theo quan hệ tiền tố (invalidate bên này không được quét bên kia).
describe("khoá hộp thoại không đụng khoá của bên nào khác", () => {
  it.each(QUERY_CASES)("%s: khác mọi khoá đang có trong repo", (_key, _factory, _url, _body, searchKey) => {
    for (const [name, foreign] of FOREIGN_KEYS) {
      expect(hashKey(searchKey), name).not.toBe(hashKey(foreign));
      expect(isPrefixOf(searchKey, foreign), name).toBe(false);
      expect(isPrefixOf(foreign, searchKey), name).toBe(false);
    }
  });

  it("tiền tố ['search'] không trùng tiền tố nào của bên khác", () => {
    for (const [name, foreign] of FOREIGN_KEYS) {
      expect(isPrefixOf([...SEARCH_QUERY_KEY_PREFIX], foreign), name).toBe(false);
    }
  });
});

// Phần nối dây cuối cùng còn thuần được (phát hiện review R2): đổi chỗ hai cờ ở đây là test đỏ.
describe("searchQueryPlan — mỗi nguồn nối đúng cờ cổng của nó", () => {
  it.each(QUERY_CASES)("%s: queryKey đúng nguồn, enabled lấy đúng cờ cùng tên", (key, _f, _url, _body, expectedKey) => {
    const gates = searchQueryGates({ isDemo: false, open: true, driveConnected: true });
    expect(searchQueryPlan(gates)[key].queryKey).toEqual([...expectedKey]);
    for (const [other] of QUERY_CASES) {
      // Chỉ cờ `other` bật → chỉ nguồn cùng tên được bật; chỉ cờ `other` tắt → chỉ nguồn đó tắt.
      expect(searchQueryPlan(gatesWith(other, true, false))[key].enabled, `cờ ${other} bật`).toBe(other === key);
      expect(searchQueryPlan(gatesWith(other, false, true))[key].enabled, `cờ ${other} tắt`).toBe(other !== key);
    }
  });

  it("demo / chưa mở → cả bốn options trong plan đều enabled false", () => {
    for (const gates of [
      searchQueryGates({ isDemo: true, open: true, driveConnected: true }),
      searchQueryGates({ isDemo: false, open: false, driveConnected: true }),
    ]) {
      const plan = searchQueryPlan(gates);
      expect(QUERY_CASES.map(([key]) => plan[key].enabled)).toEqual([false, false, false, false]);
    }
  });

  it("chưa kết nối Drive → chỉ options của nguồn files tắt", () => {
    const plan = searchQueryPlan(searchQueryGates({ isDemo: false, open: true, driveConnected: false }));
    expect(QUERY_CASES.map(([key]) => [key, plan[key].enabled])).toEqual([
      ["tasks", true],
      ["spaces", true],
      ["projects", true],
      ["files", false],
    ]);
  });
});
