import { vi, type Mock } from "vitest";

// `useRouter()` thật ném khi không có AppRouterContext nên buộc phải mock.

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

// Một router dùng chung cho cả file test: sạch giữa các ca là nhờ `clearMocks` trong `vitest.config.mts`.
const router = createMockRouter();

export function mockRouter(): MockRouter {
  return router;
}

export function nextNavigationMock() {
  return {
    useRouter: () => router,
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  };
}
