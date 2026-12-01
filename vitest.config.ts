import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // Gói "server-only" ném lỗi ngoài React Server Components; test server dùng stub rỗng.
      "server-only": path.resolve(__dirname, "src/test/server-only-stub.ts"),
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
        test: { name: "node", include: ["src/**/*.test.ts"], environment: "node" },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          include: ["src/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./src/test/setup-jsdom.ts"],
        },
      },
    ],
  },
});
