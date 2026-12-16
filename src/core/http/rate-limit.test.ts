import { describe, expect, it } from "vitest";
import { createSlidingWindowLimiter } from "./rate-limit";

function setup(overrides: { limit?: number; windowMs?: number; maxKeys?: number } = {}) {
  let time = 1_000_000;
  const limiter = createSlidingWindowLimiter({
    limit: 10,
    windowMs: 60_000,
    maxKeys: 100,
    ...overrides,
    now: () => time,
  });
  return {
    limiter,
    advance(ms: number) {
      time += ms;
    },
  };
}

describe("createSlidingWindowLimiter", () => {
  it("cho qua đủ limit lần, lần thứ limit+1 bị chặn", () => {
    const { limiter } = setup();
    for (let i = 1; i <= 10; i++) {
      expect(limiter.hit("u1")).toEqual({ allowed: true, remaining: 10 - i });
    }
    expect(limiter.hit("u1").allowed).toBe(false);
  });

  it("retryAfterSeconds làm tròn lên theo mốc cũ nhất, tối thiểu 1", () => {
    const { limiter, advance } = setup({ limit: 2 });
    limiter.hit("u1");
    advance(10_500);
    limiter.hit("u1");
    // mốc cũ nhất còn 49_500ms → 50s
    expect(limiter.hit("u1")).toEqual({ allowed: false, retryAfterSeconds: 50 });
    // còn 1ms → vẫn tối thiểu 1
    advance(49_499);
    expect(limiter.hit("u1")).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it("cửa sổ trượt: mốc hết hạn thì mở lại từng phần", () => {
    const { limiter, advance } = setup({ limit: 2 });
    limiter.hit("u1");
    advance(30_000);
    limiter.hit("u1");
    expect(limiter.hit("u1").allowed).toBe(false);
    advance(30_000); // mốc đầu đúng hết hạn, mốc hai còn
    expect(limiter.hit("u1")).toEqual({ allowed: true, remaining: 0 });
    expect(limiter.hit("u1").allowed).toBe(false);
  });

  it("lần bị chặn không kéo dài cửa sổ", () => {
    const { limiter, advance } = setup({ limit: 1 });
    limiter.hit("u1");
    advance(59_000);
    expect(limiter.hit("u1").allowed).toBe(false);
    advance(1_000);
    expect(limiter.hit("u1").allowed).toBe(true);
  });

  it("khoá tách biệt theo người dùng", () => {
    const { limiter } = setup({ limit: 1 });
    expect(limiter.hit("u1").allowed).toBe(true);
    expect(limiter.hit("u1").allowed).toBe(false);
    expect(limiter.hit("u2").allowed).toBe(true);
  });

  it("vượt maxKeys: quét khoá hết hạn trước, không đụng khoá còn hạn", () => {
    const { limiter, advance } = setup({ limit: 1, maxKeys: 2 });
    limiter.hit("old");
    advance(60_000);
    limiter.hit("live");
    limiter.hit("new"); // vượt → quét "old"
    expect(limiter.hit("live").allowed).toBe(false);
    expect(limiter.hit("new").allowed).toBe(false);
  });

  it("vượt maxKeys mà không có khoá hết hạn: bỏ khoá cũ nhất (LRU)", () => {
    const { limiter } = setup({ limit: 1, maxKeys: 2 });
    limiter.hit("a");
    limiter.hit("b");
    limiter.hit("c"); // bỏ "a"
    expect(limiter.hit("b").allowed).toBe(false);
    expect(limiter.hit("c").allowed).toBe(false);
    expect(limiter.hit("a").allowed).toBe(true); // đã bị quên
  });

  it("hit lại một khoá làm nó mới nhất, nên khoá khác bị bỏ trước", () => {
    const { limiter } = setup({ limit: 5, maxKeys: 2 });
    limiter.hit("a");
    limiter.hit("b");
    limiter.hit("a"); // a mới nhất
    limiter.hit("c"); // bỏ "b"
    expect(limiter.hit("a")).toEqual({ allowed: true, remaining: 2 });
    expect(limiter.hit("b")).toEqual({ allowed: true, remaining: 4 });
  });
});
