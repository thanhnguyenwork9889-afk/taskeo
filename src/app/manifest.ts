import type { MetadataRoute } from "next";
import { appTitle, getAppEnv } from "@/core/app";
import { PWA_BACKGROUND_COLOR, PWA_ICON_PATHS, PWA_THEME_COLOR } from "@/shared/constants/pwa";

// Web App Manifest (T090): cho phép "Cài ứng dụng" / "Thêm vào màn hình chính" trên điện thoại và máy tính.
// Next phục vụ file này ở `/manifest.webmanifest` và tự gắn `<link rel="manifest">` vào mọi trang.
// `proxy.ts` loại đường dẫn này (và `/icons/`) khỏi bộ kiểm cookie: trình duyệt tải manifest và icon **không** gửi
// cookie đăng nhập, nên nếu bị chuyển về /login thì không cài được.
//
// Tên theo môi trường (`appTitle`: bản dev là "Taskeo · Dev") để cài song song bản dev và bản chính trên cùng
// một máy mà phân biệt được. `start_url: "/"`: chưa đăng nhập thì proxy đưa về /login như mọi lần mở app.
// Chưa có service worker: không hỗ trợ ngoại tuyến, cài đặt chỉ cần manifest + icon.
export default function manifest(): MetadataRoute.Manifest {
  const title = appTitle(getAppEnv());
  return {
    id: "/",
    name: title,
    short_name: title,
    description: "Công việc, tài liệu và lịch Google của bạn trong một không gian.",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: PWA_BACKGROUND_COLOR,
    theme_color: PWA_THEME_COLOR,
    categories: ["productivity"],
    icons: [
      { src: PWA_ICON_PATHS.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: PWA_ICON_PATHS.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: PWA_ICON_PATHS.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: PWA_ICON_PATHS.svg, sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
