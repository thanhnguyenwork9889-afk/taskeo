"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient, type QueryKey, type UseQueryResult } from "@tanstack/react-query";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { workspaceKeysToInvalidate } from "@/shared/constants/query-keys";
import { useUI } from "@/shared/components/layout/ui-context";
import { useDrivePicker, type DrivePickerPhase } from "@/modules/docs";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/google/drive-files";
import { ATTACHED_LABEL, DETACHED_LABEL } from "@/shared/constants/labels";
import type { Task, TaskFileItem } from "@/shared/types";
import { deleteTaskFile, postTaskFile } from "../services/files/task-files-api";
import { taskFilesQueryKey, taskFilesQueryOptions } from "../services/files/task-files-query";
import { taskFileErrorMessage, taskFileOpenErrorMessage, type TaskFileOp } from "../services/files/task-files-state";

// Hook gắn / bỏ gắn file Drive của công việc ở chế độ configured.

function isDriveNotConnected(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE;
}

/** Hạn chờ danh sách file tải lại sau khi ghi; hết hạn thì mở khoá dù refetch chưa xong. */
const TASK_FILES_REFRESH_WAIT_MS = 5_000;

/** Xong khi `promise` xong (kể cả lỗi) hoặc sau `ms`, tuỳ cái nào trước; không bao giờ reject. */
function settleWithin(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  const settled = promise.then(
    () => undefined,
    () => undefined,
  );
  return Promise.race([settled, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Làm mới danh sách file của công việc + các khoá workspace của loại ghi `"task-files"`. Không có query nào
 * đang hiện → xong ngay, nên không treo sau unmount.
 */
function useRefreshTaskFiles(taskId: string, waitMs: number): () => Promise<void> {
  const queryClient = useQueryClient();
  const invalidate = (queryKey: QueryKey) => Promise.resolve().then(() => queryClient.invalidateQueries({ queryKey }));
  const reload = (queryKey: QueryKey) => queryClient.cancelQueries({ queryKey }).then(() => invalidate(queryKey));
  return () => {
    for (const queryKey of workspaceKeysToInvalidate("task-files")) void invalidate(queryKey).catch(() => undefined);
    return settleWithin(reload(taskFilesQueryKey(taskId)), waitMs);
  };
}

/**
 * 403 `drive_not_connected` → `router.refresh()` để layout đọc lại phiên. Vẫn chạy khi drawer đã đóng giữa
 * chừng: quyền đã mất thật thì phiên phía layout cũng phải được đọc lại.
 */
function useRefreshOnDriveRevoked(): (error: unknown) => void {
  const router = useRouter();
  return (error) => {
    if (isDriveNotConnected(error)) router.refresh();
  };
}

export interface TaskFiles {
  query: UseQueryResult<TaskFileItem[], unknown>;
  /** Đang gắn / bỏ gắn: khoá các nút gửi. */
  pending: boolean;
  /** Gắn file theo id file đích; `true` khi thành công. */
  attach: (driveFileId: string, name: string) => Promise<boolean>;
  /** Bỏ gắn file; `true` khi thành công. */
  detach: (file: TaskFileItem) => Promise<boolean>;
}

interface TaskFilesRefreshOptions {
  /** Hạn chờ danh sách file tải lại trước khi mở khoá (ms); mặc định `TASK_FILES_REFRESH_WAIT_MS`. */
  refreshWaitMs?: number;
}

export function useTaskFiles(
  task: Task,
  { refreshWaitMs = TASK_FILES_REFRESH_WAIT_MS }: TaskFilesRefreshOptions = {},
): TaskFiles {
  const query = useQuery(taskFilesQueryOptions(task.id));
  const { notify } = useUI();
  const refresh = useRefreshTaskFiles(task.id, refreshWaitMs);
  const refreshIfRevoked = useRefreshOnDriveRevoked();
  const [pending, setPending] = useState(false);
  const running = useRef(false);

  const run = async (op: TaskFileOp, name: string, send: () => Promise<unknown>, success: string) => {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    try {
      await send();
      notify(`${success} “${name}”`);
      return true;
    } catch (error) {
      refreshIfRevoked(error);
      notify(taskFileErrorMessage(error, { op, fileName: name }));
      return false;
    } finally {
      try {
        await refresh();
      } finally {
        running.current = false;
        setPending(false);
      }
    }
  };

  const attach = (driveFileId: string, name: string) =>
    run("attach", name, () => postTaskFile(task.id, driveFileId), ATTACHED_LABEL);
  const detach = (file: TaskFileItem) =>
    run("detach", file.name, () => deleteTaskFile(task.id, file.driveFileId), DETACHED_LABEL);

  return { query, pending, attach, detach };
}

interface UsePickTaskFileOptions extends TaskFilesRefreshOptions {
  /** Gắn xong qua Picker (chỉ khi còn mount). */
  onAttached?: (file: TaskFileItem) => void;
}

export interface PickTaskFile {
  phase: DrivePickerPhase;
  error: string | null;
  /** Gọi từ sự kiện bấm nút "Chọn từ Google Drive". */
  pick: () => void;
  /** Hủy lượt đang nạp script / lấy token (pha `loading`). */
  cancel: () => void;
}

/** Google Picker → `POST /api/tasks/[id]/files` (không gọi `/api/files/attach`, không tạo lối tắt). */
export function usePickTaskFile(
  task: Task,
  { onAttached, refreshWaitMs = TASK_FILES_REFRESH_WAIT_MS }: UsePickTaskFileOptions = {},
): PickTaskFile {
  const { notify } = useUI();
  const refresh = useRefreshTaskFiles(task.id, refreshWaitMs);
  const refreshIfRevoked = useRefreshOnDriveRevoked();
  const picker = useDrivePicker({
    // `name` thiếu = lỗi mở Picker: chưa gửi gắn, dùng câu riêng.
    errorMessage: (error, name) =>
      name === undefined ? taskFileOpenErrorMessage(error) : taskFileErrorMessage(error, { op: "attach", fileName: name }),
    onError: refreshIfRevoked,
  });

  const pick = () => {
    picker.choose(
      async (picked) => {
        // Làm mới trong `submit` để vẫn chạy khi drawer đã đóng giữa chừng, và cả khi lỗi.
        try {
          return await postTaskFile(task.id, picked.id);
        } finally {
          await refresh();
        }
      },
      (file) => {
        notify(`${ATTACHED_LABEL} “${file.name}”`);
        onAttached?.(file);
      },
    );
  };

  return { phase: picker.phase, error: picker.error, pick, cancel: picker.cancel };
}
