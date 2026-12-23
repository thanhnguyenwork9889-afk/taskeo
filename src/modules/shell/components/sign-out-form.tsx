"use client";

import { useFormStatus } from "react-dom";
import { useSignOut } from "@/modules/auth";
import { clearTaskDrafts, hasUnsavedTaskText } from "@/modules/tasks";
import { control, cx } from "@/shared/components/ui/styles";

export const SIGN_OUT_UNSAVED_QUESTION = "Có chữ bạn sửa trong công việc chưa lưu được. Đăng xuất sẽ mất chữ đó. Vẫn đăng xuất?";

interface SignOutFormProps {
  className?: string;
}

/** Nút submit của form đăng xuất; khoá trong lúc action chạy để không gửi hai lần (T029 · R22). */
function SignOutButton({ className }: SignOutFormProps) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={cx(control, "text-sm text-brand-ink disabled:cursor-wait disabled:opacity-60", className)}>
      {pending ? "Đang đăng xuất…" : "Đăng xuất"}
    </button>
  );
}

/** Đăng xuất: dùng ở menu tài khoản (topbar) và ở sidebar trên điện thoại, nơi topbar bị ẩn (T131 · TC06). */
export function SignOutForm({ className }: SignOutFormProps) {
  const signOut = useSignOut(clearTaskDrafts);
  // Hỏi trước khi xoá phiên: xoá xong thì chữ không còn chỗ để lưu.
  const confirmAndSignOut = async () => {
    if (hasUnsavedTaskText() && !window.confirm(SIGN_OUT_UNSAVED_QUESTION)) return;
    await signOut();
  };
  return (
    <form action={confirmAndSignOut}>
      <SignOutButton className={className} />
    </form>
  );
}
