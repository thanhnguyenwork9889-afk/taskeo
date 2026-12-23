import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { LoginView } from "@/modules/auth/server";

export const metadata: Metadata = { title: PAGE_TITLE.login };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  // Không await ở đây: để phần tĩnh của trang vẫn prerender, chỉ LoginAuthPanel (trong Suspense) đọc.
  return <LoginView searchParams={searchParams} />;
}
