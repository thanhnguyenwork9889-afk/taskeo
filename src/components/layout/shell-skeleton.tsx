// Khung chờ của cả app shell: khi chưa có mốc giờ phiên (render phía server / hydrate), khi đang chờ
// `viewerPromise` (prerender treo ở đây), khi store demo chưa nạp, và khi API workspace đang tải
// lần đầu hoặc đang chuyển về `/login` (T029 · P5).
export function ShellSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted" role="status">
      Đang tải không gian làm việc...
    </div>
  );
}
