import type { Metadata } from "next";
import { TermsOfService } from "@/modules/legal";

export const metadata: Metadata = { title: "Điều khoản sử dụng" };

export default function TermsPage() {
  return <TermsOfService />;
}
