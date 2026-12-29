"use client";

import { useEffect, useState } from "react";
import { useUI } from "@/shared/components/layout/ui-context";

/** `now` của phiên cố định từ lúc mở app; dòng thời gian cần đồng hồ chạy theo phút. */
export function useMinuteNow(): Date {
  const { now } = useUI();
  const [current, setCurrent] = useState(now);
  useEffect(() => {
    const tick = () => setCurrent(new Date());
    const first = window.setTimeout(tick, 0);
    const every = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, []);
  return current;
}
