"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ApiEnvelopeError } from "@/components/layout/api-envelope";
import { workspaceKeysToInvalidate } from "@/components/layout/query-keys";
import { useUI } from "@/components/layout/ui-context";
import { useDrivePicker, type DrivePickerPhase } from "@/components/layout/use-drive-picker";
import { DRIVE_NOT_CONNECTED_CODE } from "@/domain/drive-files";
import { ATTACHED_LABEL, DETACHED_LABEL } from "@/domain/labels";
import type { Task, TaskFileItem } from "@/domain/types";
import { deleteTaskFile, postTaskFile } from "./task-files-api";
import { taskFilesQueryKey, taskFilesQueryOptions } from "./task-files-query";
import { taskFileErrorMessage, type TaskFileOp } from "./task-files-state";

// Hook gắn / bỏ gắn file Drive của công việc ở chế độ configured (T033 · P6). Chỉ gọi khi đã đăng nhập
// (`TaskFilesSection` chỉ render ở configured); demo lưu qua `updateTask({ linkedFileIds })`.
//
// Sau mỗi lần ghi (kể cả lỗi: POST quá hạn / 502 có thể đã gắn) làm mới danh sách file của công việc và
// dữ liệu workspace (`Task.linkedFileIds`), chờ tải lại xong rồi mới mở khoá nút. Bỏ gắn **không** cập nhật lạc quan qua `setQueryData`: nút đã
// khoá trong lúc gửi, invalidate kéo lại danh sách ngay sau đó, nên không cần thêm nhánh hoàn tác khi lỗi.
// 403 `drive_not_connected` (token bị thu hồi / mất scope) → `router.refresh()` để layout đọc lại phiên và
// phần gắn chuyển sang lời mời kết nối.

function isDriveNotConnected(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE;
}

/**
 * Làm mới danh sách file của công việc + các khoá workspace của loại ghi `"task-files"`. Promise xong khi
 * các query đang hiện đã tải lại (không có query nào đang hiện → xong ngay, nên không treo sau unmount);
 * lỗi refetch không ném (`invalidateQueries` mặc định nuốt).
 */
function useInvalidateTaskFiles(taskId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    const keys = [taskFilesQueryKey(taskId), ...workspaceKeysToInvalidate("task-files")];
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  };
}

/** Câu lỗi cho thao tác; 403 `drive_not_connected` thì kèm `router.refresh()`. */
function useTaskFileError(): (error: unknown, op: TaskFileOp, fileName?: string) => string {
  const router = useRouter();
  return (error, op, fileName) => {
    if (isDriveNotConnected(error)) router.refresh();
    return taskFileErrorMessage(error, { op, fileName });
  };
}

export interface TaskFiles {
  query: UseQueryResult<TaskFileItem[], unknown>;
  /** Đang gắn / bỏ gắn: khoá các nút gửi. */
  pending: boolean;
  /** Gắn file theo id file đích; `true` khi thành công. Đang có lượt khác → `false`, không gửi. */
  attach: (driveFileId: string, name: string) => Promise<boolean>;
  /** Bỏ gắn file; `true` khi thành công. Đang có lượt khác → `false`, không gửi. */
  detach: (file: TaskFileItem) => Promise<boolean>;
}

export function useTaskFiles(task: Task): TaskFiles {
  const query = useQuery(taskFilesQueryOptions(task.id));
  const { notify } = useUI();
  const invalidate = useInvalidateTaskFiles(task.id);
  const errorMessage = useTaskFileError();
  const [pending, setPending] = useState(false);
  // Ref chặn hai lần bấm trong cùng tick, trước khi `pending` kịp render lại.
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
      notify(errorMessage(error, op, name));
      return false;
    } finally {
      // Chờ dữ liệu mới rồi mới mở khoá (review R2): mở sớm thì bấm lại trên danh sách cũ ra 404 / 409.
      await invalidate();
      running.current = false;
      setPending(false);
    }
  };

  const attach = (driveFileId: string, name: string) =>
    run("attach", name, () => postTaskFile(task.id, driveFileId), ATTACHED_LABEL);
  const detach = (file: TaskFileItem) =>
    run("detach", file.name, () => deleteTaskFile(task.id, file.driveFileId), DETACHED_LABEL);

  return { query, pending, attach, detach };
}

export interface UsePickTaskFileOptions {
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
export function usePickTaskFile(task: Task, { onAttached }: UsePickTaskFileOptions = {}): PickTaskFile {
  const { notify } = useUI();
  const invalidate = useInvalidateTaskFiles(task.id);
  const errorMessage = useTaskFileError();
  const picker = useDrivePicker({ errorMessage: (error, name) => errorMessage(error, "attach", name) });

  const pick = () => {
    picker.choose(
      async (picked) => {
        // Làm mới trong `submit` để vẫn chạy khi drawer đã đóng giữa chừng, và cả khi lỗi. Chờ dữ liệu mới
        // để pha về `idle` khi danh sách đã khớp (review R2); đã unmount thì không còn query đang hiện nên
        // promise xong ngay, không chặn.
        try {
          return await postTaskFile(task.id, picked.id);
        } finally {
          await invalidate();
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
