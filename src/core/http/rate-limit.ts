// Giới hạn tần suất cửa sổ trượt, trong bộ nhớ của một tiến trình (không chia sẻ giữa các instance).

export type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

export interface SlidingWindowLimiterOptions {
  /** Số lần tối đa trong một cửa sổ. */
  limit: number;
  windowMs: number;
  /** Số khoá tối đa giữ trong bộ nhớ. */
  maxKeys: number;
  /** Đồng hồ tiêm vào để test. */
  now?: () => number;
}

export interface SlidingWindowLimiter {
  hit(key: string): RateLimitResult;
}

export function createSlidingWindowLimiter(options: SlidingWindowLimiterOptions): SlidingWindowLimiter {
  const { limit, windowMs, maxKeys, now = Date.now } = options;
  // Thứ tự chèn của Map = thứ tự LRU (khoá dùng gần nhất ở cuối).
  const hits = new Map<string, number[]>();

  function evictFor(time: number): void {
    for (const [key, stamps] of hits) {
      if (stamps.length === 0 || stamps[stamps.length - 1] <= time - windowMs) hits.delete(key);
    }
    while (hits.size >= maxKeys) {
      const oldest = hits.keys().next();
      if (oldest.done) break;
      hits.delete(oldest.value);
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
