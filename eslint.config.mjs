import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Đuôi file test của cả hai vitest project (xem vitest.config.mts).
const TEST_FILE_GLOB = "src/**/*.test.{ts,tsx}";

// src/test/ là hạ tầng test: nó import `vitest` và `@testing-library/react`, nên code chạy thật
// không được chạm vào. Chỉ `*.test.ts` / `*.test.tsx` và chính src/test/ được import `@/test/*`.
const TEST_HELPER_PATTERN = {
  group: ["@/test", "@/test/*"],
  message: "src/test/ là hạ tầng test (import vitest, @testing-library): chỉ *.test.ts / *.test.tsx được import @/test/*.",
};

// Code chạy trên trình duyệt không chạm vào server/ (trừ server action). Hằng số riêng vì luật này
// phải được **nhập lại** vào src/components/ui/**: hàng đó khớp sau nên nó ghi đè hẳn luật của
// src/components/** (xem ghi chú ở `layerConfigs`), và trước khi sửa (phát hiện N3 của T024) thì
// chính thư mục ui/ là chỗ duy nhất trong src/ không có gì chặn `@/server/*`.
const UI_SERVER_PATTERN = {
  regex: "^@/(server/(?!auth/actions$)|app/)",
  message: "Code giao diện không import server/ (trừ server action trong server/auth/actions).",
};

// Ranh giới giữa các lớp trong src/ (xem docs/04-architecture.md).
// Lớp dưới không được import lớp trên; mỗi luật dùng `group` (glob) hoặc `regex` (khi cần ngoại lệ,
// vì phủ định kiểu gitignore không mở lại được file nằm trong thư mục đã bị chặn).
const LAYER_RULES = [
  {
    files: ["src/config/**"],
    patterns: [{ group: ["@/*"], message: "config/ là lớp thấp nhất, chỉ đọc biến môi trường." }],
  },
  {
    files: ["src/domain/**"],
    patterns: [
      {
        group: ["@/app/*", "@/server/*", "@/store/*", "@/features/*", "@/components/*", "react", "next/*"],
        message: "domain/ là logic thuần: không phụ thuộc UI, store, server hay route.",
      },
    ],
  },
  {
    files: ["src/store/**", "src/features/**", "src/components/**"],
    patterns: [UI_SERVER_PATTERN],
  },
  {
    files: ["src/components/ui/**"],
    patterns: [
      {
        group: ["@/features/*", "@/components/layout/*", "@/store/*"],
        message: "components/ui/ là UI dùng chung, không phụ thuộc feature, layout hay store.",
      },
      UI_SERVER_PATTERN,
    ],
  },
  {
    // `server-only` được alias về stub rỗng khi chạy test, nên không gì chặn lúc chạy: luật này
    // chặn trước, hiện chưa file nào trong src/test/ vi phạm.
    files: ["src/test/**"],
    patterns: [{ regex: "^@/(server|app)/", message: "Hạ tầng test không import server/ hay app/." }],
    isTestHelper: true,
  },
];

const restrictImports = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

// ESLint giữ **một** cấu hình `no-restricted-imports` cho mỗi file: config khớp sau ghi đè hẳn
// config trước, không gộp pattern. Nên mọi pattern mà một lớp cần phải có mặt **đủ** trong hàng của
// lớp đó: `TEST_HELPER_PATTERN` nhập vào từng luật lớp (một bản cho code chạy thật, một bản cho file
// test của cùng lớp — file test được dùng @/test/*), và `UI_SERVER_PATTERN` nhập lại vào ui/.
const layerConfigs = LAYER_RULES.flatMap(({ files, patterns, isTestHelper }) => {
  if (isTestHelper) return [{ files, rules: restrictImports(patterns) }];
  return [
    { files, ignores: [TEST_FILE_GLOB], rules: restrictImports([...patterns, TEST_HELPER_PATTERN]) },
    // `files: [[a, b]]` = AND trong flat config: file test **nằm trong** lớp này.
    { files: files.map((dir) => [dir, TEST_FILE_GLOB]), rules: restrictImports(patterns) },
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
