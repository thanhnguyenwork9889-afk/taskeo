/** Màu chủ đạo của app (`--color-brand` ở `globals.css`): thanh trạng thái / thanh địa chỉ khi cài như ứng dụng. */
export const PWA_THEME_COLOR = "#7960CE";

/** Màu nền màn hình khởi động của ứng dụng đã cài (`--color-brand-faint`, nền các trang). */
export const PWA_BACKGROUND_COLOR = "#FAF9FD";

/** Icon dùng ở `app/manifest.ts` và ở metadata của root layout (`apple-touch-icon`). Tệp nằm trong `public/icons/`. */
export const PWA_ICON_PATHS = {
  icon192: "/icons/icon-192.png",
  icon512: "/icons/icon-512.png",
  maskable512: "/icons/icon-maskable-512.png",
  svg: "/icons/icon.svg",
  appleTouch: "/icons/apple-touch-icon.png",
} as const;
