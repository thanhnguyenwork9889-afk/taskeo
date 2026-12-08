import { describe, expect, it, vi } from "vitest";
import { shouldRetryApiQuery } from "@/components/layout/api-envelope";
import type { TaskFileItem } from "@/domain/types";
import { fetchTaskFiles } from "./task-files-api";
import { taskFilesQueryKey, taskFilesQueryOptions } from "./task-files-query";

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

  it("khoá và retry dùng chung với phần còn lại của app", () => {
    const options = taskFilesQueryOptions("t1");
    expect(options.queryKey).toEqual(taskFilesQueryKey("t1"));
    expect(options.retry).toBe(shouldRetryApiQuery);
  });
});
