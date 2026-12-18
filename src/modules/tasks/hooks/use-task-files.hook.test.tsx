import { useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ATTACH_FILE_PATH, PICKER_TOKEN_PATH } from "@/modules/docs/services/attach-doc-api";
import type { PickedFile } from "@/modules/docs/hooks/use-drive-picker";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS, API_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { Task, TaskFileItem } from "@/shared/types/types";
import {
  callsTo,
  deferred,
  emitPickerResult,
  errorResponse,
  jsonResponse,
  pickerHookShell,
  PICKER_TOKEN_BODY,
  resetFakePicker,
  stubRoutes,
  type FetchHandler,
} from "@/test/fake-picker";
import { expireAtOnce } from "@/test/expire-at-once";
import { mockRouter, nextNavigationMock } from "@/test/next-navigation";
import { usePickTaskFile, useTaskFiles } from "./use-task-files";

// Hook gắn / bỏ gắn file Drive của công việc (T033 · P6): `useTaskFiles` (danh sách + attach / detach) và
// `usePickTaskFile` (Google Picker → `POST /api/tasks/[id]/files`, không bao giờ `/api/files/attach`).
// Picker và `fetch` là bản giả; đường lỗi chỉ dùng 401 / 403 (docs/07, "Hai tầng test").

vi.mock("@/modules/docs/services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});
vi.mock("next/navigation", () => nextNavigationMock());

const TASK: Task = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};
const FILES_PATH = "/api/tasks/t1/files";
const FILE: TaskFileItem = {
  driveFileId: "drivefile_0001",
  name: "Kế hoạch quý",
  kind: "doc",
  url: "https://docs.google.com/document/d/drivefile_0001/edit",
  createdAt: "2026-12-01T09:00:00.000Z",
};
const PICKED: PickedFile = { type: "picked", id: FILE.driveFileId, name: FILE.name, kind: "doc" };
const NOT_CONNECTED_MESSAGE = "Taskeo chưa có quyền với Google Drive. Hãy kết nối lại Google Drive rồi thử lại.";
const TASK_FILES_KEY = { queryKey: ["task-files", "t1"] };
const WORKSPACE_TASKS_KEY = { queryKey: ["workspace", "tasks"] };
/** Hạn chờ refetch nhỏ cho ca GET treo (không dùng fake timers, docs/07). */
const SHORT_WAIT_MS = 20;
/** Hạn chờ rất dài: nhả khoá trong `waitFor` (1 s) chỉ có thể do không chờ khoá workspace. */
const LONG_WAIT_MS = 60_000;

interface TaskFilesRoutes {
  post?: FetchHandler;
  del?: FetchHandler;
  get?: FetchHandler;
}

/** `GET` trả danh sách rỗng; `POST` / `DELETE` theo tham số (mặc định thành công). */
function taskFilesRoutes({ post, del, get }: TaskFilesRoutes = {}) {
  const byMethod: FetchHandler = (url, init) => {
    if (init?.method === "POST") return post ? post(url, init) : jsonResponse({ data: { file: FILE } }, 201);
    if (init?.method === "DELETE") return del ? del(url, init) : new Response(null, { status: 204 });
    return get ? get(url, init) : jsonResponse({ data: { files: [] } });
  };
  return stubRoutes({
    [PICKER_TOKEN_PATH]: () => jsonResponse(PICKER_TOKEN_BODY),
    [FILES_PATH]: byMethod,
  });
}

function postsTo(spy: ReturnType<typeof stubRoutes>) {
  return callsTo(spy, FILES_PATH).filter((init) => init?.method === "POST");
}

function setupFiles() {
  const shell = pickerHookShell();
  const invalidate = vi.spyOn(shell.queryClient, "invalidateQueries");
  const hook = renderHook(() => useTaskFiles(TASK), { wrapper: shell.wrapper });
  return { ...shell, ...hook, invalidate };
}

/** GET lần đầu trả `first`; các lần sau chờ `later` (deferred) để test thấy thời điểm dữ liệu mới về. */
function getThenDeferred(first: TaskFileItem[]) {
  const later = deferred<Response>();
  let count = 0;
  const get: FetchHandler = () => {
    count += 1;
    return count === 1 ? jsonResponse({ data: { files: first } }) : later.promise;
  };
  return { get, later, count: () => count };
}

interface Snapshot {
  busy: boolean;
  data: TaskFileItem[] | undefined;
}

/** Lần render đầu tiên mà `busy` về false sau khi đã true. */
function firstSettled(snapshots: Snapshot[]): Snapshot | undefined {
  const start = snapshots.findIndex((snapshot) => snapshot.busy);
  return start < 0 ? undefined : snapshots.slice(start).find((snapshot) => !snapshot.busy);
}

function setupPicker() {
  const shell = pickerHookShell();
  const invalidate = vi.spyOn(shell.queryClient, "invalidateQueries");
  const onAttached = vi.fn();
  const hook = renderHook(() => usePickTaskFile(TASK, { onAttached }), { wrapper: shell.wrapper });
  return { ...shell, ...hook, invalidate, onAttached };
}

/** fetch giả treo tới khi signal abort (như trình duyệt). */
const hang: FetchHandler = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });

/** Cho hẹn giờ đúng `ms` chạy ngay (không dùng fake timers, docs/07); `afterEach` gỡ. */
afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  resetFakePicker();
  vi.stubGlobal("google", { picker: {} });
});

describe("useTaskFiles", () => {
  it("đọc GET /api/tasks/t1/files qua query", async () => {
    taskFilesRoutes();
    const { result } = setupFiles();

    await waitFor(() => expect(result.current.query.status).toBe("success"));

    expect(result.current.query.data).toEqual([]);
  });

  it("attach thành công → 1 POST { driveFileId }, invalidate task-files + workspace tasks, báo", async () => {
    const fetchSpy = taskFilesRoutes();
    const { result, invalidate, notify } = setupFiles();

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.attach(FILE.driveFileId, FILE.name);
    });

    expect(ok).toBe(true);
    const posts = postsTo(fetchSpy);
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]?.body))).toEqual({ driveFileId: FILE.driveFileId });
    expect(invalidate).toHaveBeenCalledWith(TASK_FILES_KEY);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
    expect(notify).toHaveBeenCalledWith("Đã gắn “Kế hoạch quý”");
    expect(result.current.pending).toBe(false);
  });

  it("attach lỗi 403 → vẫn invalidate cả hai nhóm, báo câu lỗi, trả false", async () => {
    taskFilesRoutes({ post: () => errorResponse(403, "test_error") });
    const { result, invalidate, notify } = setupFiles();

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.attach(FILE.driveFileId, FILE.name);
    });

    expect(ok).toBe(false);
    expect(invalidate).toHaveBeenCalledWith(TASK_FILES_KEY);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
    expect(notify).toHaveBeenCalledWith(NOT_CONNECTED_MESSAGE);
    expect(mockRouter().refresh).not.toHaveBeenCalled();
  });

  it("POST 403 drive_not_connected → router.refresh + báo chưa có quyền", async () => {
    taskFilesRoutes({ post: () => errorResponse(403, "drive_not_connected") });
    const { result, notify } = setupFiles();

    await act(async () => {
      await result.current.attach(FILE.driveFileId, FILE.name);
    });

    expect(mockRouter().refresh).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(NOT_CONNECTED_MESSAGE);
  });

  it("attach 401 → câu hết phiên, không refresh", async () => {
    taskFilesRoutes({ post: () => errorResponse(401, "unauthorized") });
    const { result, notify } = setupFiles();

    await act(async () => {
      await result.current.attach(FILE.driveFileId, FILE.name);
    });

    expect(notify).toHaveBeenCalledWith("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.");
    expect(mockRouter().refresh).not.toHaveBeenCalled();
  });

  it("detach → 1 DELETE /api/tasks/t1/files/<id>, invalidate, báo đã bỏ gắn", async () => {
    const fetchSpy = taskFilesRoutes();
    const { result, invalidate, notify } = setupFiles();

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.detach(FILE);
    });

    expect(ok).toBe(true);
    const deletes = fetchSpy.mock.calls.filter(([, init]) => init?.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(String(deletes[0]?.[0])).toBe(`${FILES_PATH}/${FILE.driveFileId}`);
    expect(invalidate).toHaveBeenCalledWith(TASK_FILES_KEY);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
    expect(notify).toHaveBeenCalledWith("Đã bỏ gắn “Kế hoạch quý”");
  });

  it("detach lỗi 403 drive_not_connected → refresh, báo lỗi, vẫn invalidate, trả false", async () => {
    taskFilesRoutes({ del: () => errorResponse(403, "drive_not_connected") });
    const { result, invalidate, notify } = setupFiles();

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.detach(FILE);
    });

    expect(ok).toBe(false);
    expect(mockRouter().refresh).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(NOT_CONNECTED_MESSAGE);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
  });

  it("bấm attach hai lần cùng tick → chỉ 1 POST, lần hai trả false", async () => {
    const fetchSpy = taskFilesRoutes();
    const { result } = setupFiles();

    let results: boolean[] = [];
    await act(async () => {
      results = await Promise.all([
        result.current.attach(FILE.driveFileId, FILE.name),
        result.current.attach(FILE.driveFileId, FILE.name),
      ]);
    });

    expect(postsTo(fetchSpy)).toHaveLength(1);
    expect(results).toEqual([true, false]);
  });

  it("detach xong → lúc pending về false, danh sách đã làm mới không còn file (R2)", async () => {
    const getRoute = getThenDeferred([FILE]);
    taskFilesRoutes({ get: getRoute.get });
    const shell = pickerHookShell();
    const snapshots: Snapshot[] = [];
    const { result } = renderHook(
      () => {
        const files = useTaskFiles(TASK);
        snapshots.push({ busy: files.pending, data: files.query.data });
        return files;
      },
      { wrapper: shell.wrapper },
    );
    await waitFor(() => expect(result.current.query.data).toEqual([FILE]));

    let detaching: Promise<boolean> = Promise.resolve(false);
    act(() => {
      detaching = result.current.detach(FILE);
    });
    await waitFor(() => expect(getRoute.count()).toBe(2));
    await act(async () => {
      getRoute.later.resolve(jsonResponse({ data: { files: [] } }));
      await detaching;
    });

    expect(result.current.pending).toBe(false);
    expect(firstSettled(snapshots)?.data).toEqual([]);
  });

  it("detach xong, GET danh sách treo → vẫn nhả khoá sau hạn chờ (R14)", async () => {
    const getRoute = getThenDeferred([FILE]);
    taskFilesRoutes({ get: getRoute.get });
    const shell = pickerHookShell();
    const { result } = renderHook(() => useTaskFiles(TASK, { refreshWaitMs: SHORT_WAIT_MS }), {
      wrapper: shell.wrapper,
    });
    await waitFor(() => expect(result.current.query.data).toEqual([FILE]));

    let ok: boolean | undefined;
    act(() => {
      void result.current.detach(FILE).then((value) => (ok = value));
    });
    await waitFor(() => expect(getRoute.count()).toBe(2));

    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(ok).toBe(true);
    // Có thể gửi lượt mới ngay (ref `running` cũng đã nhả).
    await act(async () => {
      expect(await result.current.detach(FILE)).toBe(true);
    });
  });

  it("invalidate khoá workspace nhưng không chờ chúng: workspace treo, task-files nhanh → nhả ngay (R14)", async () => {
    taskFilesRoutes();
    const shell = pickerHookShell();
    const invalidate = vi.spyOn(shell.queryClient, "invalidateQueries");
    const workspaceFetch = vi.fn(async (): Promise<string[]> => {
      if (workspaceFetch.mock.calls.length === 1) return [];
      return new Promise<string[]>(() => undefined);
    });
    const { result } = renderHook(
      () => {
        useQuery({ queryKey: WORKSPACE_TASKS_KEY.queryKey, queryFn: workspaceFetch });
        return useTaskFiles(TASK, { refreshWaitMs: LONG_WAIT_MS });
      },
      { wrapper: shell.wrapper },
    );
    await waitFor(() => expect(result.current.query.status).toBe("success"));
    await waitFor(() => expect(workspaceFetch).toHaveBeenCalledTimes(1));

    act(() => {
      void result.current.detach(FILE);
    });

    await waitFor(() => expect(workspaceFetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(invalidate).toHaveBeenCalledWith(TASK_FILES_KEY);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
  });

  it("đang gắn → pending true, detach bị chặn; xong → pending false", async () => {
    const post = deferred<Response>();
    const fetchSpy = taskFilesRoutes({ post: () => post.promise });
    const { result } = setupFiles();

    let attaching: Promise<boolean> = Promise.resolve(false);
    act(() => {
      attaching = result.current.attach(FILE.driveFileId, FILE.name);
    });
    expect(result.current.pending).toBe(true);
    let detached: boolean | undefined;
    await act(async () => {
      detached = await result.current.detach(FILE);
    });
    expect(detached).toBe(false);

    await act(async () => {
      post.resolve(jsonResponse({ data: { file: FILE } }, 201));
      await attaching;
    });

    expect(result.current.pending).toBe(false);
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(0);
  });
});

describe("useTaskFiles quá hạn (T066)", () => {
  const ATTACH_TIMEOUT =
    "Gắn file quá lâu. File có thể đã được gắn — hãy xem lại danh sách tài liệu liên kết trước khi thử lại.";
  const DETACH_TIMEOUT = "Bỏ gắn file quá lâu. File có thể đã được bỏ gắn — danh sách đang được tải lại.";

  it.each([
    ["attach", GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/tasks/[id]/files"], [], [FILE], ATTACH_TIMEOUT],
    ["detach", API_WRITE_TIMEOUT_MS, [FILE], [], DETACH_TIMEOUT],
  ] as const)("%s quá hạn → báo đúng câu và danh sách được tải lại", async (op, ms, before, after, message) => {
    let gets = 0;
    const get: FetchHandler = () => jsonResponse({ data: { files: (gets += 1) === 1 ? before : after } });
    taskFilesRoutes({ get, post: hang, del: hang });
    const { result, notify } = setupFiles();
    await waitFor(() => expect(result.current.query.data).toEqual(before));
    expireAtOnce(ms);

    let ok: boolean | undefined;
    await act(async () => {
      ok = await (op === "attach" ? result.current.attach(FILE.driveFileId, FILE.name) : result.current.detach(FILE));
    });

    expect(ok).toBe(false);
    expect(notify).toHaveBeenCalledWith(message);
    expect(gets).toBe(2);
    await waitFor(() => expect(result.current.query.data).toEqual(after));
  });

  it("GET đầu chưa về mà gắn quá hạn → bỏ GET cũ, tải lại danh sách mới", async () => {
    let gets = 0;
    const get: FetchHandler = (url, init) => ((gets += 1) === 1 ? hang(url, init) : jsonResponse({ data: { files: [FILE] } }));
    taskFilesRoutes({ get, post: hang });
    const { result } = setupFiles();
    await waitFor(() => expect(gets).toBe(1));
    expireAtOnce(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/tasks/[id]/files"]);

    await act(async () => {
      await result.current.attach(FILE.driveFileId, FILE.name);
    });

    expect(gets).toBe(2);
    await waitFor(() => expect(result.current.query.data).toEqual([FILE]));
  });
});

describe("usePickTaskFile", () => {
  async function openPicker(result: ReturnType<typeof setupPicker>["result"]) {
    act(() => result.current.pick());
    await waitFor(() => expect(result.current.phase).toBe("picking"));
  }

  it("Picker trả file → đúng 1 POST /api/tasks/t1/files { driveFileId }, 0 /api/files/attach", async () => {
    const fetchSpy = taskFilesRoutes();
    const { result, invalidate, notify, onAttached } = setupPicker();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(onAttached).toHaveBeenCalledTimes(1));

    const posts = postsTo(fetchSpy);
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]?.body))).toEqual({ driveFileId: PICKED.id });
    expect(callsTo(fetchSpy, ATTACH_FILE_PATH)).toHaveLength(0);
    expect(invalidate).toHaveBeenCalledWith(TASK_FILES_KEY);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
    expect(notify).toHaveBeenCalledWith("Đã gắn “Kế hoạch quý”");
    expect(onAttached).toHaveBeenCalledWith(FILE);
    expect(result.current.phase).toBe("idle");
  });

  it("Picker gắn xong → lúc pha về idle, danh sách đã làm mới có file (R2)", async () => {
    const getRoute = getThenDeferred([]);
    taskFilesRoutes({ get: getRoute.get });
    const shell = pickerHookShell();
    const snapshots: Snapshot[] = [];
    const { result } = renderHook(
      () => {
        const files = useTaskFiles(TASK);
        const picker = usePickTaskFile(TASK);
        snapshots.push({ busy: picker.phase !== "idle", data: files.query.data });
        return picker;
      },
      { wrapper: shell.wrapper },
    );
    await waitFor(() => expect(getRoute.count()).toBe(1));

    act(() => result.current.pick());
    await waitFor(() => expect(result.current.phase).toBe("picking"));
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(getRoute.count()).toBe(2));
    await act(async () => getRoute.later.resolve(jsonResponse({ data: { files: [FILE] } })));
    await waitFor(() => expect(result.current.phase).toBe("idle"));

    expect(firstSettled(snapshots)?.data).toEqual([FILE]);
  });

  it("Picker gắn xong, GET danh sách treo → pha về idle sau hạn chờ (R14)", async () => {
    const getRoute = getThenDeferred([]);
    taskFilesRoutes({ get: getRoute.get });
    const shell = pickerHookShell();
    const onAttached = vi.fn();
    const { result } = renderHook(
      () => {
        useTaskFiles(TASK, { refreshWaitMs: SHORT_WAIT_MS });
        return usePickTaskFile(TASK, { onAttached, refreshWaitMs: SHORT_WAIT_MS });
      },
      { wrapper: shell.wrapper },
    );
    await waitFor(() => expect(getRoute.count()).toBe(1));

    act(() => result.current.pick());
    await waitFor(() => expect(result.current.phase).toBe("picking"));
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(getRoute.count()).toBe(2));

    await waitFor(() => expect(result.current.phase).toBe("idle"));
    expect(onAttached).toHaveBeenCalledWith(FILE);
  });

  it("Picker hủy → 0 POST, không báo", async () => {
    const fetchSpy = taskFilesRoutes();
    const { result, notify } = setupPicker();

    await openPicker(result);
    act(() => emitPickerResult({ type: "cancel" }));

    expect(result.current.phase).toBe("idle");
    expect(postsTo(fetchSpy)).toHaveLength(0);
    expect(callsTo(fetchSpy, ATTACH_FILE_PATH)).toHaveLength(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it("POST 403 drive_not_connected → refresh, câu chưa có quyền, vẫn invalidate", async () => {
    taskFilesRoutes({ post: () => errorResponse(403, "drive_not_connected") });
    const { result, invalidate, notify, onAttached } = setupPicker();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    await waitFor(() => expect(result.current.error).toBe(NOT_CONNECTED_MESSAGE));

    expect(mockRouter().refresh).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY);
    expect(notify).not.toHaveBeenCalled();
    expect(onAttached).not.toHaveBeenCalled();
  });

  it("lấy token 403 drive_not_connected → refresh, câu chưa có quyền", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403, "drive_not_connected") });
    const { result } = setupPicker();

    act(() => result.current.pick());
    await waitFor(() => expect(result.current.error).toBe(NOT_CONNECTED_MESSAGE));

    expect(mockRouter().refresh).toHaveBeenCalledTimes(1);
  });

  const OPEN_FAILED =
    "Không mở được Google Drive vì phản hồi quá lâu hoặc đang lỗi. Chưa có file nào được gắn — hãy thử lại.";

  it("lấy token quá hạn → chưa có file nào được gắn, 0 POST (T066)", async () => {
    const fetchSpy = stubRoutes({ [PICKER_TOKEN_PATH]: hang });
    const { result } = setupPicker();
    expireAtOnce(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/drive/picker-token"]);

    act(() => result.current.pick());
    await waitFor(() => expect(result.current.phase).toBe("idle"));

    expect(result.current.error).toBe(OPEN_FAILED);
    expect(postsTo(fetchSpy)).toHaveLength(0);
  });

  it("lấy token 502 → chưa có file nào được gắn, 0 POST (T066)", async () => {
    const fetchSpy = stubRoutes({ [PICKER_TOKEN_PATH]: () => jsonResponse({ error: { message: "Google lỗi", code: "drive_error" } }, 502) });
    const { result } = setupPicker();

    act(() => result.current.pick());
    await waitFor(() => expect(result.current.error).toBe(OPEN_FAILED));

    expect(postsTo(fetchSpy)).toHaveLength(0);
  });

  it("POST 502 sau khi chọn file → vẫn báo file có thể đã được gắn (T066)", async () => {
    taskFilesRoutes({ post: () => jsonResponse({ error: { message: "Google lỗi", code: "drive_error" } }, 502) });
    const { result } = setupPicker();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));

    await waitFor(() => expect(result.current.error).toMatch(/có thể đã được gắn/));
  });

  it("unmount lúc đang gắn → vẫn invalidate, không báo", async () => {
    const post = deferred<Response>();
    taskFilesRoutes({ post: () => post.promise });
    const { result, unmount, invalidate, notify, onAttached } = setupPicker();

    await openPicker(result);
    act(() => emitPickerResult(PICKED));
    unmount();
    await act(async () => post.resolve(jsonResponse({ data: { file: FILE } }, 201)));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(WORKSPACE_TASKS_KEY));
    expect(notify).not.toHaveBeenCalled();
    expect(onAttached).not.toHaveBeenCalled();
  });
});
