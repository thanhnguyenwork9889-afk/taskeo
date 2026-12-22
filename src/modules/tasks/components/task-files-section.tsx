"use client";

import { Suspense } from "react";
import { AlertTriangle, HardDrive, RotateCw, X } from "lucide-react";
import { attachButtonLabel, DriveFilesSkeleton, useDriveFiles } from "@/modules/docs";
import { DriveConnectPrompt } from "@/modules/auth";
import { useViewer } from "@/shared/components/layout/ui-context";
import { DocIcon } from "@/shared/components/ui/doc-icon";
import { control, cx, field, secondaryButton } from "@/shared/components/ui/styles";
import { TARGET_MISSING_LABEL, TARGET_MISSING_TITLE } from "@/shared/constants/labels";
import { driveTargetId } from "@/shared/utils/drive-files";
import type { DriveFileItem, Task, TaskFileItem } from "@/shared/types/types";

import {
  canListSpaceDriveFiles,
  canPickTaskFile,
  linkableDriveFiles,
  missingTargetIds,
  taskFileAttachState,
  taskFileErrorMessage,
  taskFilesListState,
} from "../services/task-files-state";
import { usePickTaskFile, useTaskFiles, type PickTaskFile, type TaskFiles } from "../hooks/use-task-files";

// Phần "Tài liệu liên kết" của drawer công việc ở chế độ configured (T033 · P7). Demo dùng `LinkedFiles`
// trong `task-drawer.tsx` (lưu `linkedFileIds`); drawer chọn theo `capabilities.taskFileLinks`.
// - Danh sách: `GET /api/tasks/[id]/files` (đọc DB, nên vẫn xem / bỏ gắn được khi chưa kết nối Drive).
// - Gắn: ô chọn file Drive của không gian (`GET /api/files?spaceId=`, chỉ khi đã kết nối Drive) và nút
//   Google Picker; cả hai gửi `POST /api/tasks/[id]/files`. Chưa kết nối → lời mời kết nối thay chỗ.
// Gọi `useViewer()` nên phần thân nằm trong `<Suspense>` riêng; drawer đặt key theo id công việc.
// Lượt gửi từ ô chọn / nút X (`pending`) và lượt Picker (`phase`) loại trừ nhau hai chiều: `busy` gộp cả
// hai, khoá mọi nút gửi và đặt `aria-busy` cho section (review R1).

const TITLE = "Tài liệu liên kết";
const EMPTY_TEXT = "Chưa gắn tài liệu nào.";
const LOAD_ERROR_TITLE = "Không tải được tài liệu liên kết";
const SELECT_LABEL = "Liên kết tài liệu trong không gian";
const SELECT_PLACEHOLDER = "+ Liên kết tài liệu";
const SPACE_FILES_ERROR = "Không tải được danh sách tài liệu của không gian. Vẫn có thể chọn từ Google Drive.";
const CONNECT_TITLE = "Kết nối Google Drive để gắn tài liệu";
const CONNECT_DESCRIPTION = "Tài liệu đã gắn vẫn xem và bỏ gắn được. Kết nối để gắn thêm file từ Google Drive.";
const CANCEL_LABEL = "Hủy";

const disabledClass = "disabled:cursor-not-allowed disabled:opacity-50";

interface TaskFilesSectionProps {
  task: Task;
}

export function TaskFilesSection({ task }: TaskFilesSectionProps) {
  return (
    <Suspense fallback={<DriveFilesSkeleton rows={1} />}>
      <TaskFilesBody task={task} />
    </Suspense>
  );
}

function TaskFilesBody({ task }: TaskFilesSectionProps) {
  const { driveConnected } = useViewer();
  const files = useTaskFiles(task);
  const picker = usePickTaskFile(task);
  // Danh sách file của không gian dùng cho cả ô chọn lẫn nhãn "File gốc đã bị xoá" của file đã gắn (T083).
  const canList = canListSpaceDriveFiles({ driveConnected, spaceId: task.spaceId });
  const driveFiles = useDriveFiles({ spaceId: task.spaceId ?? undefined }, { enabled: canList });
  const missingIds = missingTargetIds(driveFiles.data ?? []);
  const busy = files.pending || picker.phase !== "idle";
  const count = files.query.data?.length;
  return (
    <section aria-busy={busy || undefined}>
      <h3 className="mb-3 text-sm font-semibold">
        {TITLE} {count !== undefined && <span className="ml-1 text-xs font-normal text-muted">{count}</span>}
      </h3>
      <AttachedFiles files={files} busy={busy} missingIds={missingIds} />
      <AttachControls
        task={task}
        files={files}
        picker={picker}
        driveFiles={driveFiles}
        canList={canList}
        busy={busy}
        driveConnected={driveConnected}
      />
    </section>
  );
}

function AttachedFiles({ files, busy, missingIds }: { files: TaskFiles; busy: boolean; missingIds: ReadonlySet<string> }) {
  const { query, detach } = files;
  const data = query.data ?? [];
  const state = taskFilesListState({ status: query.status, hasData: query.data !== undefined, count: data.length });
  if (state === "loading") return <DriveFilesSkeleton rows={1} />;
  if (state === "error") return <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  if (state === "empty") return <p className="text-sm leading-6 text-muted">{EMPTY_TEXT}</p>;
  return (
    <ul>
      {data.map((file) => (
        <AttachedRow
          key={file.driveFileId}
          file={file}
          pending={busy}
          targetMissing={missingIds.has(file.driveFileId)}
          onDetach={() => void detach(file)}
        />
      ))}
    </ul>
  );
}

interface AttachedRowProps {
  file: TaskFileItem;
  pending: boolean;
  /** File gốc đã bị xoá / vào thùng rác: không mở được, chỉ còn bỏ gắn. */
  targetMissing: boolean;
  onDetach: () => void;
}

function AttachedRow({ file, pending, targetMissing, onDetach }: AttachedRowProps) {
  const nameClass = cx(control, "flex min-w-0 flex-1 items-center truncate text-left text-sm");
  return (
    <li className="flex items-center gap-2 border-b border-[#EEEBF4]">
      <DocIcon kind={file.kind} size="sm" />
      {file.url && !targetMissing ? (
        <a href={file.url} target="_blank" rel="noopener noreferrer" className={cx(nameClass, "hover:text-brand-ink")}>
          {file.name}
        </a>
      ) : (
        <span className={cx(nameClass, "cursor-default")}>{file.name}</span>
      )}
      {targetMissing && (
        <span title={TARGET_MISSING_TITLE} className="shrink-0 rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-700">
          {TARGET_MISSING_LABEL}
        </span>
      )}
      <button
        type="button"
        aria-label={`Bỏ liên kết ${file.name}`}
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={onDetach}
        className={cx(control, "flex w-11 items-center justify-center", disabledClass)}
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </li>
  );
}

interface LoadErrorProps {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}

function LoadError({ error, retrying, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="rounded-lg bg-[#F6F3FB] p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden />
        {LOAD_ERROR_TITLE}
      </p>
      <p className="mb-3 mt-1 text-xs leading-5 text-muted">{taskFileErrorMessage(error, { op: "load" })}</p>
      <button type="button" onClick={onRetry} disabled={retrying} className={cx(secondaryButton, "disabled:cursor-wait disabled:opacity-60")}>
        <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
        {retrying ? "Đang thử lại…" : "Thử lại"}
      </button>
    </div>
  );
}

interface AttachControlsProps {
  task: Task;
  files: TaskFiles;
  picker: PickTaskFile;
  /** Danh sách file Drive của không gian (đã gọi ở `TaskFilesBody`, chỉ bật khi `canList`). */
  driveFiles: ReturnType<typeof useDriveFiles>;
  canList: boolean;
  /** Đang gửi từ ô chọn / nút X hoặc Picker đang chạy. */
  busy: boolean;
  driveConnected: boolean;
}

/** Phần gắn file; danh sách file không gian do `TaskFilesBody` truyền vào (bật khi đã kết nối Drive và có không gian). */
function AttachControls({ task, files, picker, driveFiles, canList, busy, driveConnected }: AttachControlsProps) {
  const state = taskFileAttachState({ driveConnected, spaceId: task.spaceId, pending: busy });
  if (state === "connect") return <DriveConnectPrompt title={CONNECT_TITLE} description={CONNECT_DESCRIPTION} />;

  const attachedIds = [...(files.query.data ?? []).map((file) => file.driveFileId), ...task.linkedFileIds];
  return (
    <div className="mt-3 space-y-2">
      {canList &&
        (driveFiles.status === "error" ? (
          <p className="text-xs leading-5 text-muted">{SPACE_FILES_ERROR}</p>
        ) : (
          <SpaceFileSelect
            options={linkableDriveFiles(driveFiles.data ?? [], attachedIds)}
            pending={busy}
            onAttach={(file) => void files.attach(driveTargetId(file) ?? file.id, file.name)}
          />
        ))}
      <PickControl picker={picker} disabled={!canPickTaskFile(state)} />
    </div>
  );
}

interface SpaceFileSelectProps {
  options: DriveFileItem[];
  pending: boolean;
  onAttach: (file: DriveFileItem) => void;
}

function SpaceFileSelect({ options, pending, onAttach }: SpaceFileSelectProps) {
  if (options.length === 0) return null;
  return (
    <select
      aria-label={SELECT_LABEL}
      aria-busy={pending || undefined}
      disabled={pending}
      value=""
      onChange={(event) => {
        const file = options.find((option) => option.id === event.target.value);
        if (file) onAttach(file);
      }}
      className={cx(field, disabledClass)}
    >
      <option value="">{SELECT_PLACEHOLDER}</option>
      {options.map((file) => (
        <option key={file.id} value={file.id}>
          {file.name}
        </option>
      ))}
    </select>
  );
}

/**
 * Nút Google Picker: khoá + `aria-busy` + chữ chờ khi đang mở / chọn / gắn, khoá cả khi ô chọn / nút X đang
 * gửi (`disabled`); nạp script thì có nút Hủy.
 */
function PickControl({ picker, disabled }: { picker: PickTaskFile; disabled: boolean }) {
  const { phase, error, pick, cancel } = picker;
  const busy = phase !== "idle";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-busy={busy || disabled || undefined}
          disabled={busy || disabled}
          onClick={pick}
          className={cx(secondaryButton, disabledClass)}
        >
          <HardDrive className="h-4 w-4" aria-hidden />
          {attachButtonLabel(phase)}
        </button>
        {phase === "loading" && (
          <button type="button" onClick={cancel} className={cx(control, "px-3 text-sm text-muted")}>
            {CANCEL_LABEL}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs leading-5 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
