import Link from "next/link";
import { control, cx } from "@/shared/components/ui/styles";

interface LoginErrorAlertProps {
  message: string;
  /** Vẫn còn phiên (huỷ khi đang kết nối thêm quyền Drive / Lịch / Gmail) → có đường quay lại app. */
  signedIn: boolean;
}

/** Thông báo ở /login khi lượt đăng nhập Google vừa rồi không thành (TC02). */
export function LoginErrorAlert({ message, signedIn }: LoginErrorAlertProps) {
  return (
    <div className="mb-4">
      <p role="alert" className="rounded-lg bg-amber-50 p-3 text-left text-sm leading-6 text-amber-900">
        {message}
      </p>
      {signedIn && (
        <Link href="/" className={cx(control, "mt-2 flex w-full items-center justify-center text-sm font-medium text-brand-ink")}>
          Quay lại Tổng quan
        </Link>
      )}
    </div>
  );
}
