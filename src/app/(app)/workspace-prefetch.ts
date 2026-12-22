import "server-only";
import { connection } from "next/server";
import { dehydrate, QueryClient, type DehydratedState } from "@tanstack/react-query";
import { getApiUserId } from "@/core/auth/session";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";

// Tải trước bốn danh sách của workspace ở server cho chế độ configured (T089, từ ghi chú T92): dữ liệu đi
// cùng luồng HTML của layout dưới dạng trạng thái TanStack Query đã `dehydrate`, `AppShell` nạp bằng
// `HydrationBoundary` nên `ApiWorkspaceProvider` có dữ liệu ngay lượt render đầu, không chờ bốn request
// `GET /api/*` từ trình duyệt. Layout **không await** hàm này (như `getViewer()`): chỉ chỗ dùng trạng thái
// (bên trong `<Suspense>` của shell) mới chờ, nên static shell vẫn ra ngay.
//
// Cùng khoá (`WORKSPACE_QUERY_KEYS`) và cùng hàm đọc DB với bốn route GET, nên dữ liệu giống hệt những gì
// trình duyệt sẽ tải; `staleTime` của query phía client (60 s) quyết định khi nào tải lại.
//
// Không bao giờ ném và không bao giờ trả dữ liệu của người khác: demo / misconfigured / chưa đăng nhập →
// `null` (client tự tải như trước). Một danh sách lỗi chỉ vắng trong trạng thái (client tải riêng nó),
// lỗi được log bằng tên lỗi, không message.

type Reader<T> = (userId: string) => Promise<T>;

/** Một query tải trước; lỗi được log (chỉ tên lỗi) rồi ném lại để `prefetchQuery` bỏ query đó khỏi trạng thái. */
function prefetchList<T>(client: QueryClient, queryKey: readonly string[], label: string, read: Reader<T>, userId: string) {
  return client.prefetchQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await read(userId);
      } catch (error) {
        console.error("[workspace] Không tải trước được danh sách", { label, error: error instanceof Error ? error.name : "unknown" });
        throw error;
      }
    },
  });
}

export async function prefetchWorkspace(): Promise<DehydratedState | null> {
  // Như `getViewer()`: `auth()` cần request thật, nên chặn prerender bằng `connection()`. **Ngoài** try/catch: khi
  // prerender Next dùng chính lỗi / treo của `connection()` để biết phần này là động; bắt nó lại thì kết quả `null`
  // bị đóng băng vào static shell (và log nhiễu ở mỗi trang lúc build).
  await connection();
  try {
    const viewer = await getApiUserId();
    if (!viewer.ok) return null;

    const [{ listSpaces }, { listAllProjects }, { listTasks }, { listActivities }] = await Promise.all([
      import("@/modules/spaces/server"),
      import("@/modules/projects/server"),
      import("@/modules/tasks/server"),
      import("@/modules/dashboard/server"),
    ]);
    const client = new QueryClient();
    const W = WORKSPACE_QUERY_KEYS;
    await Promise.all([
      prefetchList(client, W.spaces, "spaces", listSpaces, viewer.userId),
      prefetchList(client, W.projects, "projects", listAllProjects, viewer.userId),
      prefetchList(client, W.tasks, "tasks", (userId) => listTasks(userId, {}), viewer.userId),
      prefetchList(client, W.activities, "activities", (userId) => listActivities(userId, { limit: ACTIVITY_LIST_MAX }), viewer.userId),
    ]);
    return dehydrate(client);
  } catch (error) {
    console.error("[workspace] Không tải trước được workspace", { error: error instanceof Error ? error.name : "unknown" });
    return null;
  }
}
