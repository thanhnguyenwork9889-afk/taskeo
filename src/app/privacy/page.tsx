import type { Metadata } from "next";
import { PrivacyPolicy } from "@/features/privacy/privacy-policy";

export const metadata: Metadata = { title: "Chính sách bảo mật" };

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
