import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    instantInsights: {
      // Kiểm tra mọi Page / Default segment (mặc định của Next, chỉ chạy ở `next dev`).
      // Giai đoạn 2 (T029): dữ liệu lấy từ API qua TanStack Query (chế độ demo vẫn đọc
      // localStorage), nhưng vẫn render phía client — server chỉ render khung chờ, nên dev có
      // thể còn báo segment bị "dropped". Đó là cảnh báo đã biết, không chặn build; hết khi
      // nội dung trang được render / stream từ server.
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

export default nextConfig;
