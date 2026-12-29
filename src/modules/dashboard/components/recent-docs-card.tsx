"use client";

import Link from "next/link";
import { Suspense } from "react";
import { matchesQuery, useUI, useViewer } from "@/shared/components/layout/ui-context";
import {
  FileRow,
  DriveConnectPrompt,
  DriveFilesError,
  DriveFilesSkeleton,
  driveFileSubtitle,
  useDriveFileList,
} from "@/modules/docs";
import { useWorkspace } from "@/modules/workspace";
import { linkButton } from "@/shared/components/ui/styles";
import { indexById } from "@/shared/utils/collections";

const RECENT_LIMIT = 3;
/** Lấy dư rồi mới lọc theo ô tìm kiếm + cắt 3: nếu chỉ lấy 3 thì tìm kiếm chỉ lọc trong 3 file mới nhất. */
const RECENT_FETCH_LIMIT = 20;

export function RecentDocsCard() {
  return (
    <section aria-label="Mở lại tài liệu" className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Mở lại tài liệu</h2>
        <Link href="/docs" className={linkButton}>
          Tất cả tệp
        </Link>
      </div>
      <Suspense fallback={<DriveFilesSkeleton rows={RECENT_LIMIT} />}>
        <RecentDocsBody />
      </Suspense>
    </section>
  );
}

function RecentDocsBody() {
  const { isDemo } = useViewer();
  return isDemo ? <DemoRecentDocs /> : <DriveRecentDocs />;
}

function NoRecentDocs() {
  return <p className="border-t border-line-soft py-8 text-center text-sm text-muted">Chưa có tài liệu phù hợp.</p>;
}

/** Chế độ demo: dữ liệu mẫu trong store. */
function DemoRecentDocs() {
  const { files, spaces, projects } = useWorkspace();
  const { query } = useUI();
  const recent = [...files]
    .filter((f) => matchesQuery(query, f.name))
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    .slice(0, RECENT_LIMIT);
  if (!recent.length) return <NoRecentDocs />;
  const projectById = indexById(projects);
  const spaceById = indexById(spaces);
  return recent.map((file) => {
    const project = projectById.get(file.projectId ?? "")?.name;
    const space = spaceById.get(file.spaceId ?? "")?.name;
    return <FileRow key={file.id} file={file} subtitle={[project, space].filter(Boolean).join(" · ")} demo />;
  });
}

/** Chế độ configured: file thật trong thư mục Drive của Zest Desk. */
function DriveRecentDocs() {
  const { query } = useUI();
  const { state, files, retry, retrying, error } = useDriveFileList({ limit: RECENT_FETCH_LIMIT }, query);
  if (state === "connect") return <DriveConnectPrompt />;
  if (state === "loading") return <DriveFilesSkeleton rows={RECENT_LIMIT} />;
  if (state === "error") return <DriveFilesError onRetry={retry} retrying={retrying} error={error} />;
  if (state !== "list") return <NoRecentDocs />;
  return files
    .slice(0, RECENT_LIMIT)
    .map((file) => <FileRow key={file.id} file={file} subtitle={driveFileSubtitle(file)} />);
}
