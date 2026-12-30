"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { trapTab } from "@/shared/components/ui/focus-trap";
import { openDialogs } from "@/shared/components/ui/open-dialogs";
import { control, cx } from "@/shared/components/ui/styles";
import { useScrollLock } from "@/shared/hooks/use-scroll-lock";

/** Khớp `--animate-slide-out` trong `globals.css`. */
export const SLIDE_OUT_MS = 200;

interface SlideOverProps {
  label: string;
  closeLabel: string;
  /** Nội dung thanh trên cùng, bên trái nút đóng. */
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
  /** Gọi sau khi ngăn đã trượt ra hết; nơi dùng gỡ ngăn và trả focus. */
  onClose: () => void;
}

/** Có hộp thoại khác đang mở đè lên ngăn: phím bấm là của hộp thoại đó. */
function isCovered(panel: HTMLElement | null): boolean {
  return openDialogs().some((node) => node !== panel);
}

/** Bàn phím và việc đóng hai bước: `requestClose` cho ngăn trượt ra, hết hiệu ứng mới gọi `onClose`. */
function useSlideOver(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const requestClose = useCallback(() => {
    // Rời ô đang gõ trước khi đóng để ô tự lưu kịp gửi.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setClosing(true);
  }, []);

  useEffect(() => {
    // `preventScroll`: ngăn còn nằm ngoài màn hình, để trình duyệt tự cuộn tới sẽ hỏng hiệu ứng trượt.
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (isCovered(panel.current)) return;
      if (event.key === "Escape") requestClose();
      if (event.key === "Tab") trapTab(event, panel.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => onCloseRef.current(), SLIDE_OUT_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  return { panel, closeButton, closing, requestClose };
}

/** Ngăn chi tiết trượt từ phải, có lớp phủ. Đóng bằng Esc, nút X hoặc bấm ra lớp phủ. */
export function SlideOver({ label, closeLabel, header, footer, children, onClose }: SlideOverProps) {
  const { panel, closeButton, closing, requestClose } = useSlideOver(onClose);
  useScrollLock();

  return (
    <div
      data-testid="slide-over-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
      className={cx(
        "fixed inset-0 z-40 flex justify-end overflow-hidden bg-ink/40 motion-reduce:animate-none",
        closing ? "animate-fade-out" : "animate-fade-in",
      )}
    >
      <div
        ref={panel}
        role="dialog"
        data-slide-over
        // Đang trượt ra: chữ gõ thêm lúc này sẽ mất vì ngăn sắp bị gỡ.
        inert={closing}
        aria-modal="true"
        aria-label={label}
        className={cx(
          "flex h-dvh w-full flex-col bg-white shadow-2xl motion-reduce:animate-none md:w-[92vw] md:max-w-[1120px]",
          closing ? "animate-slide-out" : "animate-slide-in",
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-3 md:pl-8">
          <div className="min-w-0 flex-1">{header}</div>
          <button
            ref={closeButton}
            type="button"
            aria-label={closeLabel}
            onClick={requestClose}
            className={cx(control, "flex w-11 shrink-0 items-center justify-center hover:bg-brand-soft")}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:flex lg:flex-col lg:overflow-hidden">{children}</div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-5 py-1.5 pb-[max(6px,env(safe-area-inset-bottom))] md:px-8">{footer}</div>
      </div>
    </div>
  );
}
