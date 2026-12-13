"use client";

import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { DocIcon } from "@/shared/components/ui/doc-icon";
import { timeAgo } from "@/shared/utils/dates";
import { ATTACHED_LABEL, ATTACHED_TITLE, TARGET_MISSING_LABEL, TARGET_MISSING_TITLE } from "@/shared/constants/labels";
import type { WorkspaceFile } from "@/shared/types/types";
import { isDriveUrl } from "@/shared/schemas/validation";
import { control, cx } from "@/shared/components/ui/styles";

interface FileRowProps {
  /** `WorkspaceFile` (store demo) hoặc `DriveFileItem` (API) đều vừa. */
  file: Pick<WorkspaceFile, "name" | "kind" | "modifiedAt" | "url"> & { shortcut?: boolean; targetMissing?: boolean };
  subtitle: string;
  /** Dữ liệu mẫu: bấm file chưa có url thì báo đây là tài liệu mẫu. */
  demo?: boolean;
  /** Nút đặt **cạnh** dòng (không lồng trong `<a>` / `<button>`), ví dụ "Bỏ gắn" (T035). */
  action?: ReactNode;
}

/** Nhãn cho lối tắt Drive (file gốc nằm chỗ khác, được gắn vào thư mục Taskeo). */
function AttachedBadge() {
  return (
    <span
      title={ATTACHED_TITLE}
      className="shrink-0 rounded-md bg-[#F0EBF8] px-2 py-0.5 text-xs text-brand-ink"
    >
      {ATTACHED_LABEL}
    </span>
  );
}

/** Thay `AttachedBadge` khi file đích của lối tắt đã xoá / mất quyền (T035). */
function TargetMissingBadge() {
  return (
    <span title={TARGET_MISSING_TITLE} className="shrink-0 rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-700">
      {TARGET_MISSING_LABEL}
    </span>
  );
}

function ShortcutBadge({ targetMissing }: { targetMissing?: boolean }) {
  return targetMissing ? <TargetMissingBadge /> : <AttachedBadge />;
}

const rowBase = "flex w-full items-center gap-3 py-3 text-left";
const rowBorder = "border-t border-line-soft";
const rowLayout = cx(rowBase, rowBorder);

/**
 * Một dòng tài liệu. File có url Drive hợp lệ thì mở Google trong tab mới.
 * Không có url (hoặc file đích đã mất): demo → nút báo tài liệu mẫu; dữ liệu thật → dòng không bấm được.
 * Có `action`: viền chuyển ra khung ngoài, dòng chiếm phần còn lại, nút nằm cạnh; không có thì markup như cũ.
 */
export function FileRow({ action, ...props }: FileRowProps) {
  if (action === undefined || action === null) return <FileRowMain {...props} layout={rowLayout} />;
  return (
    <div className={cx("flex items-center gap-2", rowBorder)}>
      <FileRowMain {...props} layout={cx(rowBase, "min-w-0 flex-1")} />
      {action}
    </div>
  );
}

/** Thân dòng (liên kết / nút demo / dòng tĩnh) với class bố cục do `FileRow` chọn. */
function FileRowMain({ file, subtitle, demo = false, layout }: Omit<FileRowProps, "action"> & { layout: string }) {
  const { notify, now } = useUI();
  // Kiểm tra lại ngay trước khi render href, phòng dữ liệu không đi qua schema. File đích đã mất → không link.
  const safeUrl = !file.targetMissing && file.url && isDriveUrl(file.url) ? file.url : null;
  const className = cx(control, layout, "hover:bg-brand-faint");
  const content = (
    <>
      <DocIcon kind={file.kind} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{file.name}</span>
          {file.shortcut && <ShortcutBadge targetMissing={file.targetMissing} />}
        </span>
        <span className="mt-1 block truncate text-xs text-muted">{subtitle}</span>
      </span>
      <span className="hidden whitespace-nowrap text-xs text-muted sm:block">{timeAgo(file.modifiedAt, now)}</span>
      {safeUrl && <ArrowUpRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
    </>
  );
  if (safeUrl) {
    return (
      <a href={safeUrl} target="_blank" rel="noreferrer" className={className}>
        {content}
      </a>
    );
  }
  if (demo) {
    return (
      <button type="button" onClick={() => notify("Tài liệu mẫu — giai đoạn 3 sẽ mở file thật trên Google Drive.")} className={className}>
        {content}
      </button>
    );
  }
  return (
    <div title="Không mở được tài liệu này" className={cx(layout, "min-h-11")}>
      {content}
    </div>
  );
}
