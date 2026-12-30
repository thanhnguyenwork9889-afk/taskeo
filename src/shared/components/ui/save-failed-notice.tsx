import { control, cx } from "@/shared/components/ui/styles";

interface SaveFailedNoticeProps {
  message: string;
  onRetry?: () => void;
  onDiscard?: () => void;
}

/** Báo dưới ô tự lưu rằng chữ chưa lưu được. */
export function SaveFailedNotice({ message, onRetry, onDiscard }: SaveFailedNoticeProps) {
  return (
    // `preventDefault`: bấm nút không làm ô mất focus (Safari không cho nút nhận focus nên `relatedTarget` rỗng).
    <div role="alert" onMouseDown={(event) => event.preventDefault()} className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-red-700">
      {message}
      {onRetry && (
        <button type="button" onClick={onRetry} className={cx(control, "px-2 font-medium underline")}>
          Thử lại
        </button>
      )}
      {onDiscard && (
        <button type="button" onClick={onDiscard} className={cx(control, "px-2 underline")}>
          Dùng bản đã lưu
        </button>
      )}
    </div>
  );
}
