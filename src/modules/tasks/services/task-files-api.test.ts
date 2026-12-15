import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { CREATE_DOC_TIMEOUT_CODE } from "@/modules/docs/services/create-doc-api";
import { ALREADY_ATTACHED_CODE } from "@/shared/utils/drive-files";
import { TOO_MANY_FILES_CODE } from "@/modules/tasks/services/task-files";
import type { TaskFileItem } from "@/shared/types/types";
import {
  TASK_FILE_CLIENT_TIMEOUT_MS,
  TASK_FILE_DETACH_TIMEOUT_MS,
  TASK_FILES_LOAD_TIMEOUT_MS,
  deleteTaskFile,
  fetchTaskFiles,
  isTaskFileItem,
  postTaskFile,
  taskFilesPath,
} from "./task-files-api";

const FILE: TaskFileItem = {
  driveFileId: "f1",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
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

afterEach(() => {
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
      { ...FILE, driveFileId: "f2", url: "http://docs.google.com/document/d/f2/edit" },
      { ...FILE, driveFileId: "f3", url: "https://evil.example/d/f3" },
    ];
    stubFetch(jsonResponse({ data: { files: bad }, error: null }));

    const files = await fetchTaskFiles("t1");

    expect(files.map((file) => file.url)).toEqual([null, null, null]);
    expect(files.map((file) => file.driveFileId)).toEqual(["f1", "f2", "f3"]);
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

describe("fetchTaskFiles hạn chờ (T042)", () => {
  it("hạn mặc định 10 s", () => {
    expect(TASK_FILES_LOAD_TIMEOUT_MS).toBe(10_000);
  });

  it("fetch treo quá hạn → ApiEnvelopeError status 0, code timeout", async () => {
    stubHangingFetch();
    const error = await rejection(fetchTaskFiles("t1", undefined, { timeoutMs: 10 }));
    expect(error.status).toBe(0);
    expect(error.code).toBe(CREATE_DOC_TIMEOUT_CODE);
  });

  it("signal ngoài đã huỷ → ném lại lỗi abort, không đổi thành timeout", async () => {
    const abortError = new DOMException("Đã huỷ", "AbortError");
    // Hạn chờ đã hết sẵn (không phụ thuộc thứ tự timer thật): cả signal ngoài lẫn hạn chờ đều đã abort.
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => AbortSignal.abort(new DOMException("t", "TimeoutError")));
    vi.stubGlobal(
      "fetch",
      vi.fn<FetchFn>(async () => Promise.reject(abortError)),
    );
    const controller = new AbortController();
    controller.abort();

    try {
      const result = fetchTaskFiles("t1", controller.signal, { timeoutMs: 1 });

      await expect(result).rejects.toBe(abortError);
      await expect(result).rejects.not.toBeInstanceOf(ApiEnvelopeError);
      expect(timeoutSpy).toHaveBeenCalledWith(1);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("init.signal truyền cho fetch huỷ khi controller ngoài huỷ", async () => {
    const fake = stubHangingFetch();
    const controller = new AbortController();

    const result = fetchTaskFiles("t1", controller.signal, { timeoutMs: 60_000 });
    const passed = fake.mock.calls[0][1]?.signal;
    expect(passed?.aborted).toBe(false);
    controller.abort();

    expect(passed?.aborted).toBe(true);
    await expect(result).rejects.not.toBeInstanceOf(ApiEnvelopeError);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(fetchTaskFiles("t1", undefined, { timeoutMs: 1_000 })).rejects.toBeInstanceOf(TypeError);
  });
});

describe("postTaskFile", () => {
  it("POST body đúng { driveFileId }, không khoá thừa; 201 → TaskFileItem", async () => {
    const fake = stubFetch(jsonResponse({ data: { file: FILE }, error: null }, 201));

    const file = await postTaskFile("t 1", "f1");

    expect(file).toEqual(FILE);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe("/api/tasks/t%201/files");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toStrictEqual({ driveFileId: "f1" });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("201 có url lạ → url null", async () => {
    stubFetch(jsonResponse({ data: { file: { ...FILE, url: "data:text/html,x" } }, error: null }, 201));
    await expect(postTaskFile("t1", "f1")).resolves.toEqual({ ...FILE, url: null });
  });

  it("201 sai hình dạng → ApiEnvelopeError", async () => {
    stubFetch(jsonResponse({ data: { files: [FILE] }, error: null }, 201));
    const error = await rejection(postTaskFile("t1", "f1"));
    expect(error.status).toBe(201);
  });

  it.each([ALREADY_ATTACHED_CODE, TOO_MANY_FILES_CODE])("409 giữ code %s", async (code) => {
    stubFetch(jsonResponse({ data: null, error: { message: "x", code } }, 409));
    const error = await rejection(postTaskFile("t1", "f1"));
    expect(error.status).toBe(409);
    expect(error.code).toBe(code);
  });

  it("hạn mặc định 45 s", () => {
    expect(TASK_FILE_CLIENT_TIMEOUT_MS).toBe(45_000);
  });

  it("fetch treo quá hạn → ApiEnvelopeError status 0, code timeout", async () => {
    stubHangingFetch();
    const error = await rejection(postTaskFile("t1", "f1", { timeoutMs: 10 }));
    expect(error.status).toBe(0);
    expect(error.code).toBe(CREATE_DOC_TIMEOUT_CODE);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(postTaskFile("t1", "f1", { timeoutMs: 1_000 })).rejects.toBeInstanceOf(TypeError);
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

  it("hạn mặc định 15 s", () => {
    expect(TASK_FILE_DETACH_TIMEOUT_MS).toBe(15_000);
  });

  it("fetch treo quá hạn → ApiEnvelopeError status 0, code timeout (review R3)", async () => {
    stubHangingFetch();
    const error = await rejection(deleteTaskFile("t1", "f1", { timeoutMs: 10 }));
    expect(error.status).toBe(0);
    expect(error.code).toBe(CREATE_DOC_TIMEOUT_CODE);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(deleteTaskFile("t1", "f1", { timeoutMs: 1_000 })).rejects.toBeInstanceOf(TypeError);
  });

  it("404 → ApiEnvelopeError giữ status, message, code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy file", code: "x_code" } }, 404));
    const error = await rejection(deleteTaskFile("t1", "f1"));
    expect(error.status).toBe(404);
    expect(error.message).toBe("Không tìm thấy file");
    expect(error.code).toBe("x_code");
  });

  it("lỗi body không phải JSON → câu mặc định, giữ status", async () => {
    stubFetch(new Response("<html>", { status: 503 }));
    const error = await rejection(deleteTaskFile("t1", "f1"));
    expect(error.status).toBe(503);
    expect(error.message.trim()).not.toBe("");
    expect(error.code).toBeUndefined();
  });
});
