import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import {
  API_READ_TIMEOUT_MS,
  API_TIMEOUT_CODE,
  API_WRITE_TIMEOUT_MS,
  GOOGLE_ROUTE_CLIENT_TIMEOUT_MS,
} from "@/shared/constants/timeouts";
import { ALREADY_ATTACHED_CODE } from "@/shared/utils/drive-files";
import { TOO_MANY_FILES_CODE } from "@/modules/tasks/services/task-files";
import type { TaskFileItem } from "@/shared/types/types";
import {
  deleteTaskFile,
  fetchTaskFiles,
  isTaskFileItem,
  postTaskFile,
  taskFilesPath,
} from "./task-files-api";

const FILE: TaskFileItem = {
  driveFileId: "file-id-0001",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/file-id-0001/edit",
  createdAt: "2026-12-08T08:00:00.000Z",
};

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn<FetchFn>(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

/** fetch giả treo cho tới khi signal huỷ, rồi reject bằng lý do huỷ (như trình duyệt). */
function stubHangingFetch() {
  const fake = vi.fn<FetchFn>(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        if (signal.aborted) return reject(signal.reason);
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

async function rejection(promise: Promise<unknown>): Promise<ApiEnvelopeError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    return error as ApiEnvelopeError;
  }
  throw new Error("expected rejection");
}

/** fetch giả trả header ngay nhưng đọc body treo cho tới khi signal huỷ. */
function stubHangingBody(status: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn<FetchFn>(async (_input, init) => {
      const json = () =>
        new Promise<never>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        });
      return { ok: status < 400, status, json } as unknown as Response;
    }),
  );
}

/** Lời gọi còn chờ ở `ms - 1`, kết thúc bằng lỗi quá hạn ở đúng `ms`; hẹn giờ được dọn. */
async function expectTimeoutAt(call: () => Promise<unknown>, ms: number) {
  vi.useFakeTimers();
  let settled = false;
  const failed = rejection(call().finally(() => (settled = true)));
  await vi.advanceTimersByTimeAsync(ms - 1);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toBe(true);
  const error = await failed;
  expect(error.status).toBe(0);
  expect(error.code).toBe(API_TIMEOUT_CODE);
  expect(vi.getTimerCount()).toBe(0);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("taskFilesPath", () => {
  it("dựng đường dẫn và encode id công việc", () => {
    expect(taskFilesPath("t1")).toBe("/api/tasks/t1/files");
    expect(taskFilesPath("a/b?c")).toBe("/api/tasks/a%2Fb%3Fc/files");
  });
});

describe("isTaskFileItem", () => {
  it("nhận TaskFileItem hợp lệ, url null cũng được", () => {
    expect(isTaskFileItem(FILE)).toBe(true);
    expect(isTaskFileItem({ ...FILE, url: null })).toBe(true);
  });

  it("từ chối thiếu trường, sai kiểu, kind lạ, id trống, url không phải Drive", () => {
    const noName = Object.fromEntries(Object.entries(FILE).filter(([key]) => key !== "name"));
    expect(isTaskFileItem(noName)).toBe(false);
    expect(isTaskFileItem({ ...FILE, kind: "pdf" })).toBe(false);
    expect(isTaskFileItem({ ...FILE, driveFileId: "  " })).toBe(false);
    // T079 R12: id phải khớp DRIVE_FILE_ID_PATTERN (không có ký tự đường dẫn, 10–128 ký tự).
    for (const driveFileId of ["f1", "a/b/c/d/e/f/g", "../../etc/passwd", "id có dấu cách 123", "x".repeat(129)]) {
      expect(isTaskFileItem({ ...FILE, driveFileId })).toBe(false);
    }
    expect(isTaskFileItem({ ...FILE, createdAt: 1 })).toBe(false);
    expect(isTaskFileItem({ ...FILE, url: "javascript:alert(1)" })).toBe(false);
    expect(isTaskFileItem(null)).toBe(false);
    expect(isTaskFileItem([FILE])).toBe(false);
  });
});

describe("fetchTaskFiles", () => {
  it("GET đúng đường dẫn đã encode, đọc { data: { files } }", async () => {
    const fake = stubFetch(jsonResponse({ data: { files: [FILE] }, error: null }));
    const signal = new AbortController().signal;

    const files = await fetchTaskFiles("t/1", signal);

    expect(files).toEqual([FILE]);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake.mock.calls[0][0]).toBe("/api/tasks/t%2F1/files");
    expect(fake.mock.calls[0][1]?.method ?? "GET").toBe("GET");
    expect(fake.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("danh sách rỗng → []", async () => {
    stubFetch(jsonResponse({ data: { files: [] }, error: null }));
    await expect(fetchTaskFiles("t1")).resolves.toEqual([]);
  });

  it("url không phải liên kết Drive HTTPS → null (không sửa phần còn lại)", async () => {
    const bad = [
      { ...FILE, url: "javascript:alert(1)" },
      { ...FILE, driveFileId: "file-id-0002", url: "http://docs.google.com/document/d/file-id-0002/edit" },
      { ...FILE, driveFileId: "file-id-0003", url: "https://evil.example/d/file-id-0003" },
    ];
    stubFetch(jsonResponse({ data: { files: bad }, error: null }));

    const files = await fetchTaskFiles("t1");

    expect(files.map((file) => file.url)).toEqual([null, null, null]);
    expect(files.map((file) => file.driveFileId)).toEqual(["file-id-0001", "file-id-0002", "file-id-0003"]);
  });

  it.each([
    ["data không phải object", { data: [FILE] }],
    ["files không phải mảng", { data: { files: FILE } }],
    ["một phần tử sai hình dạng", { data: { files: [FILE, { ...FILE, kind: "pdf" }] } }],
    ["thiếu data", { error: null }],
  ])("JSON sai hình dạng (%s) → ApiEnvelopeError", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchTaskFiles("t1"));
    expect(error.status).toBe(200);
  });

  it("404 → lỗi giữ status và message", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy công việc" } }, 404));
    const error = await rejection(fetchTaskFiles("t1"));
    expect(error.status).toBe(404);
    expect(error.message).toBe("Không tìm thấy công việc");
  });
});

describe("fetchTaskFiles hạn chờ (T066)", () => {
  it("fetch treo → quá hạn đúng API_READ_TIMEOUT_MS", async () => {
    stubHangingFetch();
    await expectTimeoutAt(() => fetchTaskFiles("t1"), API_READ_TIMEOUT_MS);
  });

  it("đọc body treo → cũng quá hạn", async () => {
    stubHangingBody(200);
    await expectTimeoutAt(() => fetchTaskFiles("t1"), API_READ_TIMEOUT_MS);
  });

  it("signal của query huỷ → fetch bị huỷ, ném lại lỗi abort gốc", async () => {
    const fake = stubHangingFetch();
    const controller = new AbortController();
    const reason = new DOMException("Đã huỷ", "AbortError");

    const result = fetchTaskFiles("t1", controller.signal);
    const passed = fake.mock.calls[0][1]?.signal;
    expect(passed?.aborted).toBe(false);
    controller.abort(reason);

    expect(passed?.aborted).toBe(true);
    await expect(result).rejects.toBe(reason);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(fetchTaskFiles("t1")).rejects.toBeInstanceOf(TypeError);
  });
});

describe("postTaskFile", () => {
  it("POST body đúng { driveFileId }, không khoá thừa; 201 → TaskFileItem", async () => {
    const fake = stubFetch(jsonResponse({ data: { file: FILE }, error: null }, 201));

    const file = await postTaskFile("t 1", "file-id-0001");

    expect(file).toEqual(FILE);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe("/api/tasks/t%201/files");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toStrictEqual({ driveFileId: "file-id-0001" });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("201 có url lạ → url null", async () => {
    stubFetch(jsonResponse({ data: { file: { ...FILE, url: "data:text/html,x" } }, error: null }, 201));
    await expect(postTaskFile("t1", "file-id-0001")).resolves.toEqual({ ...FILE, url: null });
  });

  it("201 sai hình dạng → ApiEnvelopeError", async () => {
    stubFetch(jsonResponse({ data: { files: [FILE] }, error: null }, 201));
    const error = await rejection(postTaskFile("t1", "file-id-0001"));
    expect(error.status).toBe(201);
  });

  it.each([ALREADY_ATTACHED_CODE, TOO_MANY_FILES_CODE])("409 giữ code %s", async (code) => {
    stubFetch(jsonResponse({ data: null, error: { message: "x", code } }, 409));
    const error = await rejection(postTaskFile("t1", "file-id-0001"));
    expect(error.status).toBe(409);
    expect(error.code).toBe(code);
  });

  it("fetch treo → quá hạn đúng hạn của route trong bảng", async () => {
    stubHangingFetch();
    await expectTimeoutAt(() => postTaskFile("t1", "file-id-0001"), GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/tasks/[id]/files"]);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(postTaskFile("t1", "file-id-0001")).rejects.toBeInstanceOf(TypeError);
  });
});

describe("deleteTaskFile", () => {
  it("DELETE đúng đường dẫn encode cả hai id; 204 body rỗng → xong", async () => {
    const fake = stubFetch(new Response(null, { status: 204 }));

    await expect(deleteTaskFile("t/1", "f 1")).resolves.toBeUndefined();

    const [url, init] = fake.mock.calls[0];
    expect(url).toBe("/api/tasks/t%2F1/files/f%201");
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBeUndefined();
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("fetch treo → quá hạn đúng API_WRITE_TIMEOUT_MS (review R3)", async () => {
    stubHangingFetch();
    await expectTimeoutAt(() => deleteTaskFile("t1", "file-id-0001"), API_WRITE_TIMEOUT_MS);
  });

  it("phản hồi lỗi mà đọc body treo → cũng quá hạn", async () => {
    stubHangingBody(500);
    await expectTimeoutAt(() => deleteTaskFile("t1", "file-id-0001"), API_WRITE_TIMEOUT_MS);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(deleteTaskFile("t1", "file-id-0001")).rejects.toBeInstanceOf(TypeError);
  });

  it("404 → ApiEnvelopeError giữ status, message, code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy file", code: "x_code" } }, 404));
    const error = await rejection(deleteTaskFile("t1", "file-id-0001"));
    expect(error.status).toBe(404);
    expect(error.message).toBe("Không tìm thấy file");
    expect(error.code).toBe("x_code");
  });

  it("lỗi body không phải JSON → câu mặc định, giữ status", async () => {
    stubFetch(new Response("<html>", { status: 503 }));
    const error = await rejection(deleteTaskFile("t1", "file-id-0001"));
    expect(error.status).toBe(503);
    expect(error.message.trim()).not.toBe("");
    expect(error.code).toBeUndefined();
  });
});
