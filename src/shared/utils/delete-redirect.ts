/**
 * Trạng thái điều hướng khi xoá thực thể từ trang chi tiết.
 * - `idle`: chưa xoá lần nào.
 * - `deleting`: đang gọi DELETE; `href` là đích chụp lúc bật.
 * - `failed`: DELETE báo lỗi; giữ `href` tới khi người dùng xoá lại (`true` đặt lại).
 */
export type DeleteRedirectPhase =
  | { kind: "idle" }
  | { kind: "deleting"; href: string }
  | { kind: "failed"; href: string };

export const IDLE: DeleteRedirectPhase = { kind: "idle" };

/** Hộp thoại báo `deleting` đổi. */
export function nextOnDeletingChange(phase: DeleteRedirectPhase, deleting: boolean, target: string | null): DeleteRedirectPhase {
  if (deleting) return target === null ? phase : { kind: "deleting", href: target };
  if (phase.kind === "idle") return phase;
  return { kind: "failed", href: phase.href };
}

/** Đích cần chuyển tới, hoặc null (còn thực thể, hoặc mất mà không do người dùng xoá → notFound). */
export function redirectHref(phase: DeleteRedirectPhase, exists: boolean): string | null {
  return !exists && phase.kind !== "idle" ? phase.href : null;
}
