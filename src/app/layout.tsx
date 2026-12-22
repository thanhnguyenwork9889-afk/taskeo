import type { Metadata, Viewport } from "next";
import { appTitle, getAppEnv } from "@/core/app";
import { PWA_ICON_PATHS, PWA_THEME_COLOR } from "@/shared/constants/pwa";
import { inter } from "./fonts";
import "./globals.css";

const APP_TITLE = appTitle(getAppEnv());

// `title.template` chỉ áp cho các segment *con*, nên phải khai ở root layout này; đặt trong
// page.tsx là vô tác dụng (page là segment cuối, không có con). `title.default` là bắt buộc khi
// có `template`, và là tiêu đề của các trang không tự khai `title`.
export const metadata: Metadata = {
  title: { default: APP_TITLE, template: `%s · ${APP_TITLE}` },
  description: "Công việc, tài liệu và lịch Google của bạn trong một không gian.",
  applicationName: APP_TITLE,
  // iOS không đọc icon trong manifest: cần `apple-touch-icon` riêng; `appleWebApp` cho "Thêm vào MH chính" mở toàn màn hình.
  icons: { apple: PWA_ICON_PATHS.appleTouch },
  appleWebApp: { capable: true, title: APP_TITLE, statusBarStyle: "default" },
};

// Màu thanh địa chỉ / thanh trạng thái (T090); `viewport` tách khỏi `metadata` từ Next 14.
export const viewport: Viewport = { themeColor: PWA_THEME_COLOR };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
