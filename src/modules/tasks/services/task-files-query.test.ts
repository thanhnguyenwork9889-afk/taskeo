import { describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError, shouldRetryApiQuery } from "@/core/http/api-envelope";
import { CREATE_DOC_TIMEOUT_CODE } from "@/modules/docs/services/create-doc-api";
import type { TaskFileItem } from "@/shared/types/types";
import { fetchTaskFiles } from "./task-files-api";
import { shouldRetryTaskFilesQuery, taskFilesQueryKey, taskFilesQueryOptions } from "./task-files-query";

vi.mock("./task-files-api", () => ({ fetchTaskFiles: vi.fn() }));

describe("taskFilesQueryKey", () => {
  it("khoá theo id công việc", () => {
    expect(taskFilesQueryKey("t1")).toEqual(["task-files", "t1"]);
    expect(taskFilesQueryKey("t2")).not.toEqual(taskFilesQueryKey("t1"));
  });
});

describe("taskFilesQueryOptions", () => {
  it("queryFn gọi fetchTaskFiles với id và signal, trả nguyên kết quả", async () => {
    const files: TaskFileItem[] = [];
    vi.mocked(fetchTaskFiles).mockResolvedValueOnce(files);
    const options = taskFilesQueryOptions("t1");
    const signal = new AbortController().signal;

    await expect(options.queryFn({ signal })).resolves.toBe(files);
    expect(fetchTaskFiles).toHaveBeenCalledWith("t1", signal);
  });

  it("khoá theo id công việc, retry riêng của query file", () => {
    const options = taskFilesQueryOptions("t1");
    expect(options.queryKey).toEqual(taskFilesQueryKey("t1"));
    expect(options.retry).toBe(shouldRetryTaskFilesQuery);
  });
});

describe("shouldRetryTaskFilesQuery", () => {
  it("quá hạn phía client (status 0 + CREATE_DOC_TIMEOUT_CODE) → không thử lại", () => {
    const timeout = new ApiEnvelopeError("quá lâu", 0, CREATE_DOC_TIMEOUT_CODE);
    expect(shouldRetryTaskFilesQuery(0, timeout)).toBe(false);
  });

  it.each([
    ["lỗi mạng (TypeError)", new TypeError("Failed to fetch")],
    ["status 0 không có code quá hạn", new ApiEnvelopeError("mạng", 0)],
    ["5xx", new ApiEnvelopeError("lỗi máy chủ", 500)],
    ["401", new ApiEnvelopeError("chưa đăng nhập", 401, "UNAUTHORIZED")],
  ])("%s → giống hệt shouldRetryApiQuery", (_name, error) => {
    for (const failureCount of [0, 1]) {
      expect(shouldRetryTaskFilesQuery(failureCount, error)).toBe(shouldRetryApiQuery(failureCount, error));
    }
  });

  it("đúng giá trị mong đợi: 5xx thử lại 1 lần, 401 không thử lại", () => {
    expect(shouldRetryTaskFilesQuery(0, new ApiEnvelopeError("x", 500))).toBe(true);
    expect(shouldRetryTaskFilesQuery(1, new ApiEnvelopeError("x", 500))).toBe(false);
    expect(shouldRetryTaskFilesQuery(0, new ApiEnvelopeError("x", 401))).toBe(false);
  });
});
