// Đuôi **`.mts`**, không phải `.ts` (T025): repo không đặt `"type": "module"` trong `package.json`,
// nên vite 8 (do vitest 4 kéo theo) nạp một `vitest.config.ts` như CommonJS và `configLoader: "native"`
// cảnh báo ở mỗi lần chạy. `.mts` luôn là ESM nên hết cảnh báo mà không đổi kiểu module của cả repo.
// Hệ quả: trong file này không có `__dirname`, dùng `import.meta.dirname`.
import path from "node:path";
import { defineConfig } from "vitest/config";

// Ghim múi giờ cho cả bộ test (T064) để kết quả không phụ thuộc máy chạy. Gán ở tiến trình chính,
// trước khi vitest tạo worker, nên cả hai project đều nhận; nó đè luôn `TZ` đặt ở shell. Chọn +09,
// **khác** `DEFAULT_TIME_ZONE` của app, để code dùng nhầm giờ máy thay cho múi giờ mặc định bị lộ. Test cần
// múi giờ khác thì tự đổi `process.env.TZ` rồi khôi phục. `src/test/time-zone-pin*` giữ dòng này.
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
    // Hai tầng test, phân tách theo đuôi file (xem docs/04-architecture.md):
    // `.test.ts` = logic thuần chạy ở node, `.test.tsx` = component / hook chạy ở jsdom.
    // `include` phải viết tay: glob mặc định của vitest khớp cả .ts lẫn .tsx nên một project
    // sẽ nuốt file của project kia và .test.ts chạy hai lần.
    // `extends: true` là bắt buộc: project inline không tự thừa kế `resolve.alias` ở trên.
    projects: [
      {
        extends: true,
        // `scripts/**/*.test.mjs`: test cho script Node chạy ở build / vận hành (T126), cùng môi trường node.
        test: { name: "node", include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"], environment: "node" },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          include: ["src/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./src/test/setup-jsdom.ts"],
          // Vệ sinh giữa các test là **bảo đảm của cấu hình**, không phải kỷ luật tay (review R10):
          // `clearMocks` xoá số lần gọi của mọi spy trước từng test (`next-navigation.ts` giữ một
          // router cấp module cho cả file, quên `reset tay` là số đếm rò sang test sau),
          // `unstubGlobals` trả lại `fetch` / `open` thật khi test kết thúc dù có `afterEach` hay
          // không. Hai cờ này **không** xoá implementation của `vi.fn(impl)` và không chạm các stub
          // gán thẳng vào prototype (`scrollIntoView` ở `setup-jsdom.ts`).
          clearMocks: true,
          unstubGlobals: true,
        },
      },
    ],
  },
});
