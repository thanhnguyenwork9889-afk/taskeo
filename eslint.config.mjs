import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Đuôi file test của cả hai vitest project (xem vitest.config.ts).
const TEST_FILE_GLOB = "src/**/*.test.{ts,tsx}";

// src/test/ là hạ tầng test: nó import `vitest` và `@testing-library/react`, nên code chạy thật
// không được chạm vào. Chỉ `*.test.ts` / `*.test.tsx` và chính src/test/ được import `@/test/*`.
const TEST_HELPER_PATTERN = {
  group: ["@/test", "@/test/*"],
  message: "src/test/ là hạ tầng test (import vitest, @testing-library): chỉ *.test.ts / *.test.tsx được import @/test/*.",
};

// Ranh giới giữa các lớp trong src/ (xem docs/04-architecture.md).
// Lớp dưới không được import lớp trên; code chạy trên trình duyệt không chạm vào server/.
const LAYER_RULES = [
  {
    files: ["src/config/**"],
    message: "config/ là lớp thấp nhất, chỉ đọc biến môi trường.",
    group: ["@/*"],
  },
  {
    files: ["src/domain/**"],
    message: "domain/ là logic thuần: không phụ thuộc UI, store, server hay route.",
    group: ["@/app/*", "@/server/*", "@/store/*", "@/features/*", "@/components/*", "react", "next/*"],
  },
  {
    files: ["src/store/**", "src/features/**", "src/components/**"],
    message: "Code giao diện không import server/ (trừ server action trong server/auth/actions).",
    regex: "^@/(server/(?!auth/actions$)|app/)",
  },
  {
    files: ["src/components/ui/**"],
    message: "components/ui/ là UI dùng chung, không phụ thuộc feature, layout hay store.",
    group: ["@/features/*", "@/components/layout/*", "@/store/*"],
  },
  {
    // `server-only` được alias về stub rỗng khi chạy test, nên không gì chặn lúc chạy: luật này
    // chặn trước, hiện chưa file nào trong src/test/ vi phạm.
    files: ["src/test/**"],
    message: "Hạ tầng test không import server/ hay app/.",
    regex: "^@/(server|app)/",
    isTestHelper: true,
  },
];

// Mỗi luật dùng `group` (glob) hoặc `regex` (khi cần ngoại lệ, vì phủ định kiểu gitignore
// không mở lại được file nằm trong thư mục đã bị chặn).
const restrictImports = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

// ESLint giữ **một** cấu hình `no-restricted-imports` cho mỗi file: config khớp sau ghi đè hẳn
// config trước, không gộp pattern. Nên `TEST_HELPER_PATTERN` phải được nhập vào từng luật lớp
// (một bản cho code chạy thật, một bản cho file test của cùng lớp — file test được dùng @/test/*).
const layerConfigs = LAYER_RULES.flatMap(({ files, message, group, regex, isTestHelper }) => {
  const layerPattern = regex ? { regex, message } : { group, message };
  if (isTestHelper) return [{ files, rules: restrictImports([layerPattern]) }];
  return [
    { files, ignores: [TEST_FILE_GLOB], rules: restrictImports([layerPattern, TEST_HELPER_PATTERN]) },
    // `files: [[a, b]]` = AND trong flat config: file test **nằm trong** lớp này.
    { files: files.map((dir) => [dir, TEST_FILE_GLOB]), rules: restrictImports([layerPattern]) },
  ];
});

// Các lớp không có luật riêng ở trên (app/, server/, proxy.ts) vẫn phải bị chặn import @/test/*.
// Phải đứng **trước** layerConfigs, vì config sau ghi đè hẳn và layerConfigs đã mang sẵn pattern này.
const testHelperConfig = {
  files: ["src/**"],
  ignores: ["src/test/**", TEST_FILE_GLOB],
  rules: restrictImports([TEST_HELPER_PATTERN]),
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  testHelperConfig,
  ...layerConfigs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
