import { vi, type Mock } from "vitest";

// Mock dùng chung cho `next/navigation` trong các test component (T024 · P2).
//
// **Vì sao buộc phải mock.** `useRouter()` thật đọc `AppRouterContext` và **ném**
// `'invariant expected app router to be mounted'` khi không có provider, nên mọi component gọi
// `useRouter` / `usePathname` / `useSearchParams` (hộp thoại tìm kiếm, `AppShell`,
// `DriveConnectPrompt`…) sẽ chết ngay ở lượt render đầu nếu không mock. Dựng provider **thật** thì
// phải deep-import `next/dist/shared/lib/app-router-context.shared-runtime` — đúng thứ `AGENTS.md`
// cảnh báo: nội bộ Next đổi giữa các bản, và test sẽ vỡ ở chỗ không ai đoán được.
//
// **Lời gọi `vi.mock` nằm ở từng file test**, không nằm trong `setup-jsdom.ts`: mock toàn cục làm
// mọi test viết sau này ngầm chạy với router giả mà không ai thấy, và một test điều hướng thật sẽ
// xanh vì lý do sai. Mỗi file test tự khai:
//
// ```ts
// import { mockRouter, nextNavigationMock } from "@/test/next-navigation";
// vi.mock("next/navigation", () => nextNavigationMock());
// ```

/** Các phương thức của `AppRouterInstance` mà repo đang dùng, dạng spy. */
export interface MockRouter {
  push: Mock<(href: string, options?: unknown) => void>;
  replace: Mock<(href: string, options?: unknown) => void>;
  back: Mock<() => void>;
  forward: Mock<() => void>;
  refresh: Mock<() => void>;
  prefetch: Mock<(href: string) => void>;
}

function createMockRouter(): MockRouter {
  return {
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  };
}

// Một router cho mỗi **file** test (vitest nạp lại module graph cho từng file), chứ không phải một
// object mới cho mỗi lần `useRouter()`: component gọi hook nhiều lần và test phải lấy lại đúng spy
// đó.
//
// **Không có hàm reset nào ở đây, và đừng thêm lại** (phát hiện N4 của T024, vòng review 2): số lần
// gọi của sáu spy dưới đây do `clearMocks: true` của project `jsdom` xoá trước từng test — khai một
// lần ở `vitest.config.mts`, áp cho mọi file `.test.tsx`. Bản đầu có `resetMockRouter()` và dặn gọi
// nó trong `beforeEach`; sau khi bật `clearMocks` thì xoá cả ba lời gọi đó đi mà 53 test vẫn xanh,
// tức lời dặn không còn gì giữ. Nếu có ngày bỏ `clearMocks` thì **đó** là chỗ phải sửa, không phải
// thêm kỷ luật tay vào từng file test.
const router = createMockRouter();

/** Router giả mà `useRouter()` trả về; dùng để khẳng định `expect(router.push)…`. */
export function mockRouter(): MockRouter {
  return router;
}

/**
 * Giá trị thay thế cho module `next/navigation`. Chỉ ba hook mà repo dùng ở client; thiếu hook nào
 * thì component gọi nó sẽ báo "is not a function" — lỗi rõ ràng, hơn là một mock im lặng trả
 * `undefined`.
 */
export function nextNavigationMock() {
  return {
    useRouter: () => router,
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  };
}
