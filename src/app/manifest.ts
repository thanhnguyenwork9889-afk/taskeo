import type { MetadataRoute } from "next";
import { appTitle, getAppEnv } from "@/core/app";
import { PWA_BACKGROUND_COLOR, PWA_ICON_PATHS, PWA_THEME_COLOR } from "@/shared/constants/pwa";

// Web App Manifest: cho phép "Cài ứng dụng" / "Thêm vào màn hình chính" trên điện thoại và máy tính.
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
