import { describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError, shouldRetryApiQuery } from "@/core/http/api-envelope";
import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import type { TaskFileItem } from "@/shared/types";
import { fetchTaskFiles } from "../../../services/files/task-files-api";
import { taskFilesQueryKey, taskFilesQueryOptions } from "../../../services/files/task-files-query";

vi.mock("../../../services/files/task-files-api", () => ({ fetchTaskFiles: vi.fn() }));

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

  it("khoá theo id công việc, retry chung của API", () => {
    const options = taskFilesQueryOptions("t1");
    expect(options.queryKey).toEqual(taskFilesQueryKey("t1"));
    expect(options.retry).toBe(shouldRetryApiQuery);
  });
});

describe("retry của query danh sách file", () => {
  it("quá hạn phía client → không thử lại", () => {
    const timeout = new ApiEnvelopeError("quá lâu", 0, API_TIMEOUT_CODE);
    expect(taskFilesQueryOptions("t1").retry(0, timeout)).toBe(false);
  });
});
