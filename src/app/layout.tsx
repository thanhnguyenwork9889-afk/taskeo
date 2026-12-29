import type { Metadata, Viewport } from "next";
import { appTitle, getAppEnv } from "@/core/app";
import { PWA_ICON_PATHS, PWA_THEME_COLOR } from "@/shared/constants/pwa";
import { beVietnam } from "./fonts";
import "./globals.css";

const APP_TITLE = appTitle(getAppEnv());

// `title.template` chỉ áp cho các segment *con*, nên phải khai ở root layout này; đặt trong page.tsx là vô
// tác dụng (page là segment cuối, không có con).
export const metadata: Metadata = {
  title: { default: APP_TITLE, template: `%s · ${APP_TITLE}` },
  description: "Công việc, tài liệu và lịch Google của bạn trong một không gian.",
  applicationName: APP_TITLE,
  icons: { apple: PWA_ICON_PATHS.appleTouch },
  appleWebApp: { capable: true, title: APP_TITLE, statusBarStyle: "default" },
};

// Màu thanh địa chỉ / thanh trạng thái; `viewport` tách khỏi `metadata` từ Next 14.
export const viewport: Viewport = { themeColor: PWA_THEME_COLOR };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${beVietnam.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
