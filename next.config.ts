import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { sentryBuildOptions } from "./src/core/monitoring/sentry-build-options";

const nextConfig: NextConfig = {
  // Image Docker (T098) cần server tự đứng được (`.next/standalone`); build Vercel / máy local giữ như cũ.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    instantInsights: {
      // Kiểm tra mọi Page / Default segment (mặc định của Next, chỉ chạy ở `next dev`).
      // Dữ liệu workspace vẫn đọc ở client (demo: localStorage; configured: API qua TanStack
      // Query), nhưng khung chờ của AppShell vẫn đặt trang vào cây và mỗi trang tự chờ qua
      // `PageGate` (T032), nên Next render được segment trang và không còn báo "dropped".
      validationLevel: "warning",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Source map lên Sentry + cắt bớt SDK (T097); không có `SENTRY_AUTH_TOKEN` thì không sinh source map.
export default withSentryConfig(nextConfig, sentryBuildOptions(process.env));
