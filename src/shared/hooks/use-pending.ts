"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Trả `false` khi component gọi `run` đã unmount: việc sau `await` (đóng hộp thoại, điều hướng, notify) phải
 * dừng.
 */
export type IsActive = () => boolean;

/**
 * Trạng thái "đang gửi" cho nút submit chờ một Promise (vd. POST không gian có thể mất ~10 s vì tạo thư mục
 * Drive).
 */
export function usePending() {
  const busy = useRef(false);
  const mounted = useRef(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (task: (active: IsActive) => Promise<void>): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await task(() => mounted.current);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);
  return { pending, run };
}
