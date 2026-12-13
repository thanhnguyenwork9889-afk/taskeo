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

// Code giao diện không chạm vào server/, phần server của core/ hay entry server.ts của module. Hằng số vì luật này
// phải được **nhập lại** vào mọi hàng hẹp hơn: hàng khớp sau ghi đè hẳn luật của hàng rộng
// (xem ghi chú ở `layerConfigs`), và trước khi sửa (phát hiện N3 của T024) thì
// components/ui/ (nay là shared/components/ui/) là chỗ duy nhất trong src/ không có gì chặn `@/server/*`.
const UI_SERVER_PATTERN = {
  regex: "^@/(server/|app/|modules/[^/]+/server$|core/(auth/|google/|ops/|db$|crypto$|error-summary$|token-cipher|http/api-response$))",
  message: "Code giao diện không import server/, phần server của core/ hay server.ts của module (server action lấy qua index.ts).",
};

// Ranh giới giữa các lớp trong src/ (xem docs/04-architecture.md).
// Lớp dưới không được import lớp trên; mỗi luật dùng `group` (glob) hoặc `regex` (khi cần ngoại lệ,
// vì phủ định kiểu gitignore không mở lại được file nằm trong thư mục đã bị chặn).
// core/ và shared/ là hai lớp đáy: không import ngược lên module, app hay các thư mục cũ đang chờ chuyển.
const UPPER_LAYERS = "modules|app|features|store|components|server|domain";
const UPPER_LAYER_PATTERN = {
  regex: `^@/(${UPPER_LAYERS})(/|$)`,
  message: "core/ và shared/ không import module, app hay lớp nghiệp vụ.",
};
const PURE_PATTERN = {
  group: ["react", "next/*"],
  message: "shared/{types,schemas,constants,utils} là code thuần: không phụ thuộc React hay Next.",
};

// Module chỉ được dùng qua public API: `@/modules/<tên>` (client) hoặc `@/modules/<tên>/server`.
// Bên trong một module thì import tương đối. File test được import sâu.
const DEEP_MODULE_PATTERN = {
  regex: "^@/modules/[^/]+/(?!server$)",
  message: "Chỉ import module qua index.ts (@/modules/<tên>) hoặc server.ts; trong cùng module dùng đường dẫn tương đối.",
};

// Riêng ra để file test của domain/ (test tích hợp, vd. lọc công việc trên dữ liệu mẫu) được miễn.
const DOMAIN_MODULE_PATTERN = {
  regex: "^@/modules/",
  message: "domain/ là logic thuần: không phụ thuộc module.",
};

const MODULE_UPPER_PATTERN = {
  regex: "^@/(app|features|store|components)(/|$)",
  message: "modules/ không import app/ hay các thư mục cũ.",
};

const LAYER_RULES = [
  {
    files: ["src/modules/**"],
    patterns: [MODULE_UPPER_PATTERN],
  },
  {
    // Phần chạy ở trình duyệt của module. Hàng hẹp hơn ghi đè hàng src/modules/**, nên nhập lại đủ.
    files: ["src/modules/*/{components,hooks,store,views}/**"],
    patterns: [MODULE_UPPER_PATTERN, UI_SERVER_PATTERN],
  },
  {
    files: ["src/core/**"],
    patterns: [UPPER_LAYER_PATTERN],
  },
  {
    files: ["src/shared/**"],
    patterns: [UPPER_LAYER_PATTERN, UI_SERVER_PATTERN],
  },
  {
    // Hàng hẹp hơn ghi đè hàng src/shared/**, nên phải nhập lại đủ pattern.
    files: ["src/shared/{types,schemas,constants,utils}/**"],
    patterns: [UPPER_LAYER_PATTERN, UI_SERVER_PATTERN, PURE_PATTERN],
  },
  {
    files: ["src/domain/**"],
    patterns: [
      {
        group: ["@/app/*", "@/server/*", "@/store/*", "@/features/*", "@/components/*", "@/core/*", "react", "next/*"],
        message: "domain/ là logic thuần: không phụ thuộc UI, store, server hay route.",
      },
      DOMAIN_MODULE_PATTERN,
    ],
  },
  {
    files: ["src/store/**", "src/features/**", "src/components/**"],
    patterns: [UI_SERVER_PATTERN],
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
// test của cùng lớp — file test được dùng @/test/*), và `UI_SERVER_PATTERN` nhập lại vào hàng con của shared/.
// `files: [[a, b]]` = AND trong flat config: file test **nằm trong** lớp này. File test của core/ và
// shared/ được import ngược lên (test tích hợp, vd. query-keys.test đối chiếu khoá của hộp thoại tìm).
const testRows = (files, patterns) =>
  patterns.length === 0
    ? []
    : [{ files: files.map((dir) => [dir, TEST_FILE_GLOB]), rules: restrictImports(patterns) }];

const layerConfigs = LAYER_RULES.flatMap(({ files, patterns, isTestHelper }) => {
  if (isTestHelper) return [{ files, rules: restrictImports(patterns) }];
  return [
    { files, ignores: [TEST_FILE_GLOB], rules: restrictImports([...patterns, TEST_HELPER_PATTERN, DEEP_MODULE_PATTERN]) },
    ...testRows(files, patterns.filter((pattern) => ![UPPER_LAYER_PATTERN, DOMAIN_MODULE_PATTERN, MODULE_UPPER_PATTERN].includes(pattern))),
  ];
});

// Các lớp không có luật riêng ở trên (app/, server/, proxy.ts) vẫn phải bị chặn import @/test/*.
// Phải đứng **trước** layerConfigs, vì config sau ghi đè hẳn và layerConfigs đã mang sẵn pattern này.
const testHelperConfig = {
  files: ["src/**"],
  ignores: ["src/test/**", TEST_FILE_GLOB],
  rules: restrictImports([TEST_HELPER_PATTERN, DEEP_MODULE_PATTERN]),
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
