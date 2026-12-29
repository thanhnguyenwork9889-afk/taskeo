/**
 * Dấu hiệu Zest Desk: lát cam trên mặt bàn. Chỉ để trang trí, tên app luôn đứng cạnh bằng chữ.
 * `scripts/generate-pwa-icons.mjs` vẽ cùng hình này cho icon PWA và favicon: sửa một nơi thì sửa cả nơi kia.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M4 20a12 12 0 0 1 24 0z" fill="#FF6B2C" />
      <path d="M16 20V11M16 20l-6.4-6.4M16 20l6.4-6.4" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" fill="none" />
      <rect x="2" y="23" width="28" height="4" rx="1.5" fill="#14163A" />
    </svg>
  );
}
