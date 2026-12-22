import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import Link from "next/link";
import { primaryButton } from "@/shared/components/ui/styles";

// Nằm trong slot `children` của AppShell nhưng không bọc `PageGate` (T032): có thể render cả lúc
// shell còn chờ, nên không được dùng `useUI()` / `useWorkspace()` (pages-gated.test.ts kiểm).
export const metadata: Metadata = { title: PAGE_TITLE.notFound };

export default function NotFound() {
  return (
    <div className="flex flex-col items-center py-20 text-center">
      <h1 className="text-2xl font-semibold">Không tìm thấy trang</h1>
      <p className="mt-3 text-sm text-muted">Không gian hoặc dự án này không tồn tại, hoặc đã bị xoá.</p>
      <Link href="/" className={`${primaryButton} mt-6`}>
        Về Tổng quan
      </Link>
    </div>
  );
}
