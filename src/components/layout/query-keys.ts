// Key TanStack Query dùng chung giữa `components/layout` và `features/` (T017).
// `components/layout` không import `features/`, nên key nằm ở đây để hộp thoại tạo tài liệu
// invalidate được danh sách file Drive mà `features/docs` đang hiển thị.
//
// Luật đặt key: key nào **chỉ một** feature dùng thì khai ngay trong feature đó
// (vd. `API_ACTIVITIES_QUERY_KEY` và `API_TASKS_QUERY_KEY` ở
// `features/dashboard/activity-card-query.ts`); key nằm ở đây khi **hai lớp khác nhau** cần đúng
// cùng một key, như `DRIVE_FILES_QUERY_KEY` mà hộp thoại tạo tài liệu invalidate và `features/docs`
// hiển thị.
//
// **T023 đã thử rồi hoàn nguyên việc gộp key để chia cache** (hộp thoại tìm kiếm Ctrl+K cũng gọi
// `GET /api/tasks`, `GET /api/spaces`, `GET /api/files?limit=100`): đừng làm lại. Chia một key chỉ
// an toàn khi **toàn bộ** options của hai bên giống nhau, không phải chỉ hình dạng dữ liệu.
// TanStack giữ **một** bản options cho mỗi key (observer cập nhật sau cùng thắng), nên hai bên khác
// `queryFn` / khác `retry` / khác **lớp lỗi** thì fetcher nào chạy là không xác định và object
// `error` chảy sang cả hai bên — mọi nhánh `instanceof` ở cả hai phía bắt chéo thành `false`
// (mất xử lý 401 và mất nhánh 403 `drive_not_connected`). Hộp thoại tìm kiếm vì vậy dùng **key
// riêng** dưới tiền tố `["search", …]` khai trong `search-query.ts`; giá phải trả là `/api/tasks`
// và `/api/files` có thể được gọi hai lần khi cả hai bên cùng mount (chặn bởi `staleTime` 60 s).

/** Tiền tố key danh sách file Drive (`GET /api/files`); invalidate key này làm mới mọi danh sách. */
export const DRIVE_FILES_QUERY_KEY = ["drive-files"] as const;

/** Danh sách không gian từ `GET /api/spaces` (chế độ configured). */
export const API_SPACES_QUERY_KEY = ["api-spaces"] as const;

/** Key đầy đủ của một danh sách file Drive theo tham số lọc. */
export function driveFilesQueryKey<P>(params: P): readonly [...typeof DRIVE_FILES_QUERY_KEY, P] {
  return [...DRIVE_FILES_QUERY_KEY, params];
}

/** Danh sách dự án của một không gian từ `GET /api/spaces/[id]/projects`. */
export function apiProjectsQueryKey(spaceId: string): readonly [...typeof API_SPACES_QUERY_KEY, string, "projects"] {
  return [...API_SPACES_QUERY_KEY, spaceId, "projects"];
}
