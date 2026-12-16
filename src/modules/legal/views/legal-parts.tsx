// Phần trình bày và email liên hệ dùng chung cho các trang pháp lý công khai. Được prerender tĩnh:
// không đọc cookie, header, biến chế độ đăng nhập hay đồng hồ.
import type { ReactNode } from "react";
import Link from "next/link";

const CONTACT_EMAIL = "thanhnguyen.work9889@gmail.com";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="break-words font-medium text-brand-ink underline" rel="noreferrer">
      {children}
    </a>
  );
}

export function InternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-brand-ink underline">
      {children}
    </Link>
  );
}

export function ContactLink() {
  return <ExternalLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</ExternalLink>;
}
