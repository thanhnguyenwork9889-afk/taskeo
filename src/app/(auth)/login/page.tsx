import type { Metadata } from "next";
import { getApiUserId } from "@/core/auth/session";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { LoginView } from "@/modules/auth/server";

export const metadata: Metadata = { title: PAGE_TITLE.login };

async function hasSession(): Promise<boolean> {
  return (await getApiUserId()).ok;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  // Không await ở đây: để phần tĩnh của trang vẫn prerender, chỉ LoginAuthPanel (trong Suspense) đọc.
  return <LoginView searchParams={searchParams} hasSession={hasSession} />;
}
