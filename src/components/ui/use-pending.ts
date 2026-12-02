"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Trạng thái "đang gửi" cho nút submit chờ một Promise (vd. POST không gian có thể mất ~10 s vì tạo
 * thư mục Drive). `run(task)` bỏ qua lần gọi thứ hai khi lần trước chưa xong — chặn bằng ref nên
 * hai cú bấm trong cùng một tick (trước khi `pending` kịp render) cũng chỉ gửi một lần.
 */
export function usePending() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const run = useCallback(async (task: () => Promise<void>): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await task();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);
  return { pending, run };
}
