import type { Metadata } from "next";
import { PrivacyPolicy } from "@/modules/legal";

export const metadata: Metadata = { title: "Chính sách bảo mật" };

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
