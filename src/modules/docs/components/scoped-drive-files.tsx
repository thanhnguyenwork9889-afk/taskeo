"use client";

import { Suspense } from "react";
import { FileText, Link2Off, Plus, SearchX, type LucideIcon } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { control, cx, primaryButton } from "@/shared/components/ui/styles";
import { UNLINK_LABEL, unlinkAriaLabel } from "@/shared/constants/labels";
import type { DriveFileItem } from "@/shared/types/types";
import { AttachDriveButton } from "./attach-drive-button";
import { DriveConnectPrompt, DriveFilesError, DriveFilesSkeleton } from "./drive-files-states";
import { FileRow } from "./file-row";
import { driveFileCountLabel, scopedDriveFilesParams, scopedFileSubtitle, type DriveFileScope } from "../services/scoped-drive-files-state";
import { useDriveFileList } from "../hooks/use-drive-files";
import { useUnlinkDriveFile } from "../hooks/use-unlink-drive-file";

// Khối file Drive theo phạm vi không gian / dự án (T034), chỉ dùng ở chế độ configured
// (nơi gọi tự rẽ nhánh demo). Không tự vẽ card: trang không gian và aside trang dự án đã có card.

/** `panel`: nút nằm một hàng phía trên danh sách (card rộng); `aside`: nút xếp dọc dưới danh sách (cột hẹp). */
export type ScopedDriveFilesLayout = "panel" | "aside";

interface ActionsProps {
  /** Không gian chọn sẵn trong hộp thoại (id DB). */
  spaceId: string;
  /** Dự án chọn sẵn (id DB); bỏ trống ở trang không gian. */
  projectId?: string;
  layout?: ScopedDriveFilesLayout;
}

interface ScopedDriveFilesProps extends ActionsProps {
  scope: DriveFileScope;
}

const SKELETON_ROWS = 3;

/** Danh sách file Drive của một không gian / dự án kèm nút "Tạo tài liệu" và "Gắn file từ Drive". */
export function ScopedDriveFiles({ scope, spaceId, projectId, layout = "panel" }: ScopedDriveFilesProps) {
  const actions = <ScopedDriveFilesActions spaceId={spaceId} projectId={projectId} layout={layout} />;
  return (
    <div>
      {layout === "panel" && actions}
      <ScopedDriveFileList scope={scope} />
      {layout === "aside" && actions}
    </div>
  );
}

/** Hai nút mở hộp thoại tạo / gắn với không gian / dự án hiện tại chọn sẵn. Dùng riêng khi nút nằm ở tiêu đề card. */
export function ScopedDriveFilesActions({ spaceId, projectId, layout = "panel" }: ActionsProps) {
  const { openCreate } = useUI();
  const create = () => openCreate({ kind: "doc", spaceId, projectId });
  return (
    <div className={layout === "aside" ? "mt-5 grid gap-3" : "mb-4 flex flex-wrap items-center justify-end gap-3"}>
      <button type="button" onClick={create} className={primaryButton}>
        <Plus className="h-4 w-4" aria-hidden />
        Tạo tài liệu
      </button>
      <AttachDriveButton spaceId={spaceId} projectId={projectId} />
    </div>
  );
}

/** Chỉ phần danh sách (6 trạng thái). Tự bọc `<Suspense>` vì `useViewer()` có thể treo. */
export function ScopedDriveFileList({ scope }: { scope: DriveFileScope }) {
  return (
    <Suspense fallback={<DriveFilesSkeleton rows={SKELETON_ROWS} />}>
      <ScopedDriveFileListBody scope={scope} />
    </Suspense>
  );
}

function ScopedDriveFileListBody({ scope }: { scope: DriveFileScope }) {
  const { query } = useUI();
  const { state, files, error, retry, retrying } = useDriveFileList(scopedDriveFilesParams(scope), query);
  const { unlink, pendingIds } = useUnlinkDriveFile();
  if (state === "demo") return null;
  if (state === "connect") return <DriveConnectPrompt />;
  if (state === "loading") return <DriveFilesSkeleton rows={SKELETON_ROWS} />;
  if (state === "error") return <DriveFilesError onRetry={retry} retrying={retrying} error={error} />;
  if (state === "empty") return <ScopedDriveFilesEmpty scope={scope} searching={Boolean(query.trim())} />;
  return (
    <div>
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          subtitle={scopedFileSubtitle(file, scope)}
          action={file.shortcut ? <UnlinkButton file={file} pending={pendingIds.includes(file.id)} onUnlink={unlink} /> : undefined}
        />
      ))}
    </div>
  );
}

interface UnlinkButtonProps {
  file: DriveFileItem;
  pending: boolean;
  onUnlink: (file: DriveFileItem) => void;
}

/** Nút icon "Bỏ gắn" cạnh dòng lối tắt (T035); không hỏi xác nhận vì lối tắt vào thùng rác Drive. */
function UnlinkButton({ file, pending, onUnlink }: UnlinkButtonProps) {
  return (
    <button
      type="button"
      aria-label={unlinkAriaLabel(file.name)}
      title={UNLINK_LABEL}
      aria-busy={pending || undefined}
      disabled={pending}
      onClick={() => onUnlink(file)}
      className={cx(
        control,
        "flex w-11 shrink-0 items-center justify-center text-muted hover:bg-brand-faint hover:text-brand-ink",
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      <Link2Off className="h-4 w-4" aria-hidden />
    </button>
  );
}

const EMPTY_COPY: Record<DriveFileScope["kind"], { title: string; description: string }> = {
  space: {
    title: "Chưa có tài liệu trong không gian này",
    description: "Tạo tài liệu Google đầu tiên hoặc gắn file có sẵn bằng “Gắn file từ Drive”.",
  },
  project: {
    title: "Chưa có tài liệu trong dự án",
    description: "Tạo tài liệu mới hoặc gắn file có sẵn từ Drive vào dự án này.",
  },
};

const SEARCH_COPY = { title: "Không có tài liệu khớp tìm kiếm", description: "Thử từ khoá khác hoặc xoá ô tìm kiếm." };

/** Rỗng: mời tạo / gắn (nút nằm ở khối hành động); đang tìm kiếm thì chỉ gợi ý đổi từ khoá. */
function ScopedDriveFilesEmpty({ scope, searching }: { scope: DriveFileScope; searching: boolean }) {
  const copy = searching ? SEARCH_COPY : EMPTY_COPY[scope.kind];
  return <EmptyBlock icon={searching ? SearchX : FileText} {...copy} />;
}

/** Bản nhẹ của `EmptyState` để đặt **trong** card có sẵn (EmptyState tự vẽ card riêng). */
function EmptyBlock({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center border-t border-line-soft px-4 py-8 text-center">
      <Icon className="mb-3 h-8 w-8 text-[#8B71C2]" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">{description}</p>
    </div>
  );
}

/**
 * Chuỗi số đếm tài liệu của phạm vi ("–" khi chưa có dữ liệu). Cùng query key với danh sách nên
 * không gọi API thêm. Dùng `useViewer()` nên phải nằm trong `<Suspense>` — xem `ScopedDriveFileCount`.
 */
export function useScopedDriveFileCount(scope: DriveFileScope): string {
  const { state, total } = useDriveFileList(scopedDriveFilesParams(scope), "");
  return driveFileCountLabel(state, total);
}

/** Số đếm dạng chữ để đặt vào badge / thẻ thống kê; tự bọc `<Suspense fallback="–">`. */
export function ScopedDriveFileCount({ scope }: { scope: DriveFileScope }) {
  return (
    <Suspense fallback="–">
      <ScopedDriveFileCountText scope={scope} />
    </Suspense>
  );
}

function ScopedDriveFileCountText({ scope }: { scope: DriveFileScope }) {
  return useScopedDriveFileCount(scope);
}
