/**
 * Trạng thái điều hướng khi xoá thực thể từ trang chi tiết (T060 · R8, T96).
 * - `idle`: không xoá, hoặc xoá lỗi mà thực thể còn.
 * - `deleting`: đang gọi DELETE; `href` là đích chụp lúc bật.
 * - `failed`: DELETE báo lỗi; giữ `href` vì cờ `false` có thể tới cùng lượt render với việc thực
 *   thể biến mất (refetch gỡ nó) — lúc đó vẫn phải điều hướng thay vì 404.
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

/** Sau commit: DELETE lỗi mà thực thể còn → về idle (trang bình thường, mất sau đó thì 404). */
export function settleOnExists(phase: DeleteRedirectPhase, exists: boolean): DeleteRedirectPhase {
  return phase.kind === "failed" && exists ? IDLE : phase;
}

/** Đích cần chuyển tới, hoặc null (còn thực thể, hoặc mất mà không do người dùng xoá → notFound). */
export function redirectHref(phase: DeleteRedirectPhase, exists: boolean): string | null {
  return !exists && phase.kind !== "idle" ? phase.href : null;
}
