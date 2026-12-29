"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { matchesQuery, useUI, useViewer } from "@/shared/components/layout/ui-context";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { DOC_KIND_LABEL } from "@/shared/constants/labels";
import type { DocKind } from "@/shared/types";
import { APP_NAME } from "@/core/app";
import { indexById } from "@/shared/utils/collections";
import { useWorkspace } from "@/modules/workspace";
import { card, cx, primaryButton } from "@/shared/components/ui/styles";
import { AttachDriveButton } from "../components/attach/attach-drive-button";
import { docsPageTitle, parseDocKindParam } from "../services/files/docs-params";
import { DriveConnectPrompt, DriveFilesError, DriveFilesSkeleton, LoadMoreFiles } from "../components/files/drive-files-states";
import { driveFileSubtitle } from "../services/files/drive-files-state";
import { FileRow } from "../components/files/file-row";
import { DocKindFilter } from "../components/files/doc-kind-filter";
import { useDriveFilePages } from "../hooks/files/use-drive-files";

/** Cỡ một trang file Drive của Kho lưu trữ (giới hạn trên của API); trang kế tiếp tải bằng nút "Tải thêm". */
const DOCS_LIMIT = 100;
const SKELETON_ROWS = 5;
const listCard = cx(card, "px-5 pb-3 pt-2");

export function DocsView() {
  const { openCreate } = useUI();
  // getAll (không phải get): `generateMetadata` phía server thấy cả mảng khi `?type=doc&type=sheet`, nên
  // client cũng phải đưa cả mảng vào parser để <title> không lệch <h1>.
  const kind = parseDocKindParam(useSearchParams().getAll("type"));
  const title = docsPageTitle(kind);
  const create = () => openCreate({ kind: "doc", docKind: kind ?? undefined });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs text-muted">{APP_NAME} / {title}</p>
          <h1 className="text-[32px] font-bold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted">Tài liệu Google của bạn, mới sửa gần nhất xếp trước.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <AttachDriveButton />
          <button type="button" onClick={create} className={primaryButton}>
            <Plus className="h-4 w-4" aria-hidden />
            Tạo {kind ? DOC_KIND_LABEL[kind].toLowerCase() : "tài liệu"}
          </button>
        </div>
      </div>
      <DocKindFilter active={kind} />
      <Suspense fallback={<section className={listCard}><DriveFilesSkeleton rows={SKELETON_ROWS} /></section>}>
        <DocsBody kind={kind} onCreate={create} />
      </Suspense>
    </div>
  );
}

function DocsBody({ kind, onCreate }: { kind: DocKind | null; onCreate: () => void }) {
  const { isDemo } = useViewer();
  return (
    <>
      {isDemo ? <DemoDocsList kind={kind} onCreate={onCreate} /> : <DriveDocsList kind={kind} onCreate={onCreate} />}
      <p className="text-xs text-muted">
        {isDemo
          ? "Chế độ demo: tài liệu mẫu lưu trong trình duyệt này, chưa nối với Google Drive."
          : "Tài liệu thật trong các thư mục Drive của Zest Desk. Với quyền drive.file, Zest Desk chỉ thấy file do Zest Desk tạo hoặc bạn gắn qua Zest Desk; file tạo trực tiếp trên Drive cần gắn bằng “Gắn file từ Drive” mới hiện ở đây."}
      </p>
    </>
  );
}

/** Chế độ demo: dữ liệu mẫu trong store, tạo bản nháp lưu ngay vào store. */
function DemoDocsList({ kind, onCreate }: { kind: DocKind | null; onCreate: () => void }) {
  const { files, spaces, projects } = useWorkspace();
  const { query } = useUI();
  const spaceById = indexById(spaces);
  const projectById = indexById(projects);
  const visible = [...files]
    .filter((f) => (!kind || f.kind === kind) && matchesQuery(query, f.name))
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  if (!visible.length) {
    return (
      <EmptyState
        icon={FileText}
        title="Ý tưởng bắt đầu từ trang trắng"
        description="Chưa có tài liệu ở đây. Tạo bản nháp đầu tiên và bắt đầu ghi lại ý tưởng."
        actionLabel="Tạo tài liệu"
        onAction={onCreate}
      />
    );
  }
  return (
    <section className={listCard}>
      {visible.map((file) => {
        const project = projectById.get(file.projectId ?? "")?.name;
        const space = spaceById.get(file.spaceId ?? "")?.name;
        return <FileRow key={file.id} file={file} subtitle={[project, space].filter(Boolean).join(" · ")} demo />;
      })}
    </section>
  );
}

/** Chế độ configured: file thật trong thư mục Drive của Zest Desk, lọc loại qua `?type=`. */
function DriveDocsList({ kind, onCreate }: { kind: DocKind | null; onCreate: () => void }) {
  const { query } = useUI();
  const pages = useDriveFilePages({ kind: kind ?? undefined, limit: DOCS_LIMIT }, query);
  const { state, files, error, retry, retrying } = pages;
  if (state === "list") {
    return (
      <section className={listCard}>
        {files.map((file) => (
          <FileRow key={file.id} file={file} subtitle={driveFileSubtitle(file)} />
        ))}
        {pages.hasMore && <LoadMoreFiles onLoad={pages.loadMore} loading={pages.loadingMore} failed={pages.loadMoreFailed} />}
      </section>
    );
  }
  if (state === "empty" || state === "demo") return <DriveDocsEmpty kind={kind} searching={Boolean(query.trim())} onCreate={onCreate} />;
  return (
    <section className={listCard}>
      {state === "connect" && <DriveConnectPrompt />}
      {state === "loading" && <DriveFilesSkeleton rows={SKELETON_ROWS} />}
      {state === "error" && <DriveFilesError onRetry={retry} retrying={retrying} error={error} />}
    </section>
  );
}

/** Rỗng ở chế độ configured: mời tạo file Drive đầu tiên; khi đang tìm kiếm thì chỉ gợi ý đổi từ khoá. */
function DriveDocsEmpty({ kind, searching, onCreate }: { kind: DocKind | null; searching: boolean; onCreate: () => void }) {
  if (searching) {
    return (
      <EmptyState
        icon={FileText}
        title="Không có tài liệu khớp tìm kiếm"
        description="Thử từ khoá khác hoặc xoá ô tìm kiếm."
      />
    );
  }
  const none = kind ? `Chưa có tài liệu nào ở mục ${DOC_KIND_LABEL[kind]}` : "Chưa có tài liệu Google nào";
  return (
    <EmptyState
      icon={FileText}
      title={none}
      description="Tạo tài liệu đầu tiên ngay trong Zest Desk, hoặc gắn file có sẵn bằng nút “Gắn file từ Drive”. Zest Desk chỉ thấy file do Zest Desk tạo hoặc bạn gắn qua Zest Desk."
      actionLabel="Tạo tài liệu"
      onAction={onCreate}
    />
  );
}
