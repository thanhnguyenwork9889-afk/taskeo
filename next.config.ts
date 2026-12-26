import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { sentryBuildOptions } from "./src/core/monitoring/setup/sentry-build-options";

const nextConfig: NextConfig = {
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    instantInsights: {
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

// Source map lên Sentry + cắt bớt SDK; không có `SENTRY_AUTH_TOKEN` thì không sinh source map.
export default withSentryConfig(nextConfig, sentryBuildOptions(process.env));
