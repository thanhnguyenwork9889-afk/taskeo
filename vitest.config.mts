// Đuôi `.mts`, không phải `.ts`: repo không đặt `"type": "module"` trong `package.json`, nên vite 8 (do
// vitest 4 kéo theo) nạp một `vitest.config.ts` như CommonJS và `configLoader: "native"` cảnh báo ở mỗi lần
// chạy.
import path from "node:path";
import { defineConfig } from "vitest/config";

// Ghim múi giờ cho cả bộ test để kết quả không phụ thuộc máy chạy. Gán ở tiến trình chính, trước khi vitest
// tạo worker, nên cả hai project đều nhận; nó đè luôn `TZ` đặt ở shell.
process.env.TZ = "Asia/Tokyo";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Gói "server-only" ném lỗi ngoài React Server Components; test server dùng stub rỗng.
      "server-only": path.resolve(import.meta.dirname, "src/test/server-only-stub.ts"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "node", include: ["src/**/*.test.ts", "scripts/**/*.test.mjs", ".claude/hooks/**/*.test.mjs"], environment: "node" },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          include: ["src/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./src/test/setup-jsdom.ts"],
          // Vệ sinh giữa các test là bảo đảm của cấu hình, không phải kỷ luật tay: `clearMocks` xoá số lần
          // gọi của mọi spy trước từng test (`next-navigation.ts` giữ một router cấp module cho cả file, quên
          // `reset tay` là số đếm rò sang test sau), `unstubGlobals` trả lại `fetch` / `open` thật khi test
          // kết thúc dù có `afterEach` hay không.
          clearMocks: true,
          unstubGlobals: true,
        },
      },
    ],
  },
});
