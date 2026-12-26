import type { Metadata } from "next";
import { PAGE_TITLE } from "@/shared/constants/labels";
import { LoginView } from "@/modules/auth/server";

export const metadata: Metadata = { title: PAGE_TITLE.login };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return <LoginView searchParams={searchParams} />;
}
