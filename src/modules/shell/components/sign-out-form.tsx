"use client";

import { useFormStatus } from "react-dom";
import { useSignOut } from "@/modules/auth";
import { control, cx } from "@/shared/components/ui/styles";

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
  const signOut = useSignOut();
  return (
    <form action={signOut}>
      <SignOutButton className={className} />
    </form>
  );
}
