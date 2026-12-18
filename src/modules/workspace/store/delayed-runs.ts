/** Hẹn giờ sống cùng provider; dọn thì huỷ hết và không nhận thêm (lần ghi có thể quá hạn sau unmount). */
export interface DelayedRuns {
  schedule: (task: () => void, delayMs: number) => void;
  /** Gọi trong effect; trả hàm dọn (bật lại được, như StrictMode). */
  activate: () => () => void;
}

export function createDelayedRuns(): DelayedRuns {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let active = false;
  return {
    schedule(task, delayMs) {
      if (!active) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        task();
      }, delayMs);
      timers.add(timer);
    },
    activate() {
      active = true;
      return () => {
        active = false;
        timers.forEach((timer) => clearTimeout(timer));
        timers.clear();
      };
    },
  };
}
