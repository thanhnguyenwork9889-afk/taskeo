"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

interface ReplaceRouteProps {
  href: string;
}

/**
 * Chuyển sang `href` (thay mục lịch sử) rồi render rỗng. Dùng khi trang chi tiết mất thực thể giữa
 * chừng lúc đang xoá: tránh trang trống kẹt lại khi hộp thoại đã unmount trước khi kịp điều hướng.
 */
export function ReplaceRoute({ href }: ReplaceRouteProps) {
  const router = useRouter();
  useEffect(() => {
    router.replace(href);
  }, [router, href]);
  return null;
}
