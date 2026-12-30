"use client";

import { useLayoutEffect } from "react";

/** Khoá cuộn trang khi component còn hiện; bù bề rộng thanh cuộn để nội dung phía sau không giật ngang. */
export function useScrollLock(): void {
  useLayoutEffect(() => {
    const { documentElement: root, body } = document;
    const previous = { overflow: root.style.overflow, paddingRight: body.style.paddingRight };
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (root.clientWidth > 0 && scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = previous.overflow;
      body.style.paddingRight = previous.paddingRight;
    };
  }, []);
}
