/**
 * Trạng thái điều hướng khi xoá thực thể từ trang chi tiết (T060 · R8, T96).
 * - `idle`: chưa xoá lần nào.
 * - `deleting`: đang gọi DELETE; `href` là đích chụp lúc bật.
 * - `failed`: DELETE báo lỗi; giữ `href` tới khi người dùng xoá lại (`true` đặt lại). Cờ `false` có
 *   thể tới trước lần render mà refetch gỡ thực thể, nên không đoán theo thời gian: quyết định chỉ
 *   theo `exists` hiện hành. Hệ quả chấp nhận: thực thể mất ở nơi khác sau một lần xoá lỗi thì
 *   điều hướng thay vì 404.
 */
export type DeleteRedirectPhase =
  | { kind: "idle" }
  | { kind: "deleting"; href: string }
  | { kind: "failed"; href: string };

export const IDLE: DeleteRedirectPhase = { kind: "idle" };

/** Hộp thoại báo `deleting` đổi. `target` null (thực thể đã mất) thì không chụp được đích → giữ pha. */
export function nextOnDeletingChange(phase: DeleteRedirectPhase, deleting: boolean, target: string | null): DeleteRedirectPhase {
  if (deleting) return target === null ? phase : { kind: "deleting", href: target };
  if (phase.kind === "idle") return phase;
  return { kind: "failed", href: phase.href };
}

/** Đích cần chuyển tới, hoặc null (còn thực thể, hoặc mất mà không do người dùng xoá → notFound). */
export function redirectHref(phase: DeleteRedirectPhase, exists: boolean): string | null {
  return !exists && phase.kind !== "idle" ? phase.href : null;
}
