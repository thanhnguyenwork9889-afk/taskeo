import { vi, type Mock } from "vitest";

// Vì sao buộc phải mock.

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

// Nếu có ngày bỏ `clearMocks` thì đó là chỗ phải sửa, không phải thêm kỷ luật tay vào từng file test.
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
