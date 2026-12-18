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

// Ranh giới giữa các lớp trong src/ (xem docs/04-architecture.md): app → modules → core và shared.
// Lớp dưới không được import lớp trên; mỗi luật dùng `group` (glob) hoặc `regex` (khi cần ngoại lệ,
// vì phủ định kiểu gitignore không mở lại được file nằm trong thư mục đã bị chặn).

// Code giao diện không chạm vào phần server của core/ hay entry server.ts của module. Hằng số vì luật
// này phải được **nhập lại** vào mọi hàng hẹp hơn: hàng khớp sau ghi đè hẳn luật của hàng rộng
// (xem ghi chú ở `layerConfigs`).
const UI_SERVER_PATTERN = {
  regex: "^@/(modules/[^/]+/server$|core/(auth/|google/|ops/|db$|crypto$|error-summary$|token-cipher|http/api-response$|monitoring/(report-server-error|request-error|init-server|flush)$))",
  message: "Code giao diện không import phần server của core/ hay server.ts của module (server action lấy qua index.ts).",
};

// core/ và shared/ là hai lớp đáy. File test của chúng được import ngược lên (test tích hợp).
const UPPER_LAYER_PATTERN = {
  regex: "^@/(modules|app)(/|$)",
  message: "core/ và shared/ không import module hay app.",
};

const PURE_PATTERN = {
  group: ["react", "next/*"],
  message: "shared/{types,schemas,constants,utils} là code thuần: không phụ thuộc React hay Next.",
};

const SERVICE_PATTERN = {
  group: ["react", "next/*"],
  message: "services/ của module không phụ thuộc React hay Next (đặt ở hooks/ hoặc components/).",
};

const APP_PATTERN = {
  regex: "^@/app(/|$)",
  message: "modules/ không import app/.",
};

// Module chỉ được dùng qua public API: `@/modules/<tên>` (client) hoặc `@/modules/<tên>/server`.
// Bên trong một module thì import tương đối. File test được import sâu.
const DEEP_MODULE_PATTERN = {
  regex: "^@/modules/[^/]+/(?!server$)",
  message: "Chỉ import module qua index.ts (@/modules/<tên>) hoặc server.ts; trong cùng module dùng đường dẫn tương đối.",
};

const LAYER_RULES = [
  {
    files: ["src/core/**"],
    patterns: [UPPER_LAYER_PATTERN],
  },
  {
    files: ["src/shared/**"],
    patterns: [UPPER_LAYER_PATTERN, UI_SERVER_PATTERN],
  },
  {
    files: ["src/shared/{types,schemas,constants,utils}/**"],
    patterns: [UPPER_LAYER_PATTERN, UI_SERVER_PATTERN, PURE_PATTERN],
  },
  {
    files: ["src/modules/**"],
    patterns: [APP_PATTERN],
  },
  {
    // Phần chạy ở trình duyệt của module.
    files: ["src/modules/*/{components,hooks,store,views}/**"],
    patterns: [APP_PATTERN, UI_SERVER_PATTERN],
  },
  {
    // services/ (không gồm services/server/) là hàm thuần và lời gọi API phía client. Ngoại lệ:
    // server action của auth, chạy trên server nên rơi về hàng src/modules/**.
    files: ["src/modules/*/services/*.{ts,tsx}"],
    ignores: ["src/modules/auth/services/actions.ts"],
    patterns: [APP_PATTERN, UI_SERVER_PATTERN, SERVICE_PATTERN],
  },
  {
    // `server-only` được alias về stub rỗng khi chạy test, nên không gì chặn lúc chạy: luật này
    // chặn trước, hiện chưa file nào trong src/test/ vi phạm.
    files: ["src/test/**"],
    patterns: [
      { regex: "^@/(app/|core/(db|crypto|auth/|google/)|modules/[^/]+/server$)", message: "Hạ tầng test không import code server hay app/." },
    ],
    isTestHelper: true,
  },
];

const restrictImports = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

// ESLint giữ **một** cấu hình `no-restricted-imports` cho mỗi file: config khớp sau ghi đè hẳn
// config trước, không gộp pattern. Nên mọi pattern mà một lớp cần phải có mặt **đủ** trong hàng của
// lớp đó: `TEST_HELPER_PATTERN` nhập vào từng luật lớp (một bản cho code chạy thật, một bản cho file
// test của cùng lớp — file test được dùng @/test/*), và `UI_SERVER_PATTERN` nhập lại vào các hàng hẹp hơn.
// `files: [[a, b]]` = AND trong flat config: file test **nằm trong** lớp này. File test của core/ và
// shared/ được import ngược lên (test tích hợp, vd. query-keys.test đối chiếu khoá của hộp thoại tìm).
const testRows = (files, patterns) =>
  patterns.length === 0
    ? []
    : [{ files: files.map((dir) => [dir, TEST_FILE_GLOB]), rules: restrictImports(patterns) }];

const layerConfigs = LAYER_RULES.flatMap(({ files, ignores = [], patterns, isTestHelper }) => {
  if (isTestHelper) return [{ files, rules: restrictImports(patterns) }];
  return [
    {
      files,
      ignores: [...ignores, TEST_FILE_GLOB],
      rules: restrictImports([...patterns, TEST_HELPER_PATTERN, DEEP_MODULE_PATTERN]),
    },
    ...testRows(files, patterns.filter((pattern) => ![UPPER_LAYER_PATTERN, APP_PATTERN, SERVICE_PATTERN].includes(pattern))),
  ];
});

// Các lớp không có luật riêng ở trên (app/, proxy.ts) vẫn phải bị chặn import @/test/*.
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
    // Worktree của phiên Claude khác nằm trong repo (kèm .next và node_modules riêng): không phải code của cây này.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
