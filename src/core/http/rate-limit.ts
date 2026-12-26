// Giới hạn tần suất cửa sổ trượt, trong bộ nhớ của một tiến trình (không chia sẻ giữa các instance).

type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

interface SlidingWindowLimiterOptions {
  /** Số lần tối đa trong một cửa sổ. */
  limit: number;
  windowMs: number;
  /** Số khoá tối đa giữ trong bộ nhớ. */
  maxKeys: number;
  /** Đồng hồ tiêm vào để test. */
  now?: () => number;
}

interface SlidingWindowLimiter {
  hit(key: string): RateLimitResult;
}

export function createSlidingWindowLimiter(options: SlidingWindowLimiterOptions): SlidingWindowLimiter {
  const { limit, windowMs, maxKeys, now = Date.now } = options;
  const hits = new Map<string, number[]>();
  let lastSweep = Number.NEGATIVE_INFINITY;

  // Chỉ chạy khi một khoá MỚI đến lúc bộ nhớ đầy. Khoá cũ nhất thường là khoá đã hết hạn, và khoá đang bị
  // chặn mà còn gọi lại được đưa về cuối nên khó bị đuổi.
  function evictFor(time: number): void {
    if (time - lastSweep >= windowMs) {
      lastSweep = time;
      for (const [key, stamps] of hits) {
        if (stamps.length === 0 || stamps[stamps.length - 1] <= time - windowMs) hits.delete(key);
      }
    }
    if (hits.size >= maxKeys) {
      const oldest = hits.keys().next();
      if (!oldest.done) hits.delete(oldest.value);
    }
  }

  return {
    hit(key) {
      const time = now();
      const windowStart = time - windowMs;
      const previous = hits.get(key);
      const stamps = (previous ?? []).filter((stamp) => stamp > windowStart);

      if (previous === undefined && hits.size >= maxKeys) evictFor(time);
      hits.delete(key);

      if (stamps.length >= limit) {
        hits.set(key, stamps);
        const retryMs = stamps[0] + windowMs - time;
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)) };
      }

      stamps.push(time);
      hits.set(key, stamps);
      return { allowed: true, remaining: limit - stamps.length };
    },
  };
}
