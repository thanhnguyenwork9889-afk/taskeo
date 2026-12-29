/**
 * Màu thanh trạng thái / thanh địa chỉ khi cài như ứng dụng: trùng nền trang (`--color-canvas` ở
 * `globals.css`).
 */
export const PWA_THEME_COLOR = "#F8F8F8";

/** Màu nền màn hình khởi động của ứng dụng đã cài (`--color-brand-faint`, nền các trang). */
export const PWA_BACKGROUND_COLOR = "#F8F8F8";

/** Icon dùng ở `app/manifest.ts` và ở metadata của root layout (`apple-touch-icon`). */
export const PWA_ICON_PATHS = {
  icon192: "/icons/icon-192.png",
  icon512: "/icons/icon-512.png",
  maskable512: "/icons/icon-maskable-512.png",
  svg: "/icons/icon.svg",
  appleTouch: "/icons/apple-touch-icon.png",
} as const;
