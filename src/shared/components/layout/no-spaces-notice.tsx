"use client";

import { flushSync } from "react-dom";
import { primaryButton, secondaryButton } from "@/shared/components/ui/styles";
import { useUI } from "./ui-context";

interface NoSpacesNoticeProps {
  /** Vì sao cần không gian, theo thứ đang định tạo. */
  description: string;
  onClose: () => void;
}

/** Nội dung hộp thoại tạo / gắn khi chưa có không gian nào: giải thích và mời tạo không gian (T133). */
export function NoSpacesNotice({ description, onClose }: NoSpacesNoticeProps) {
  const { openCreate } = useUI();
  const createSpace = () => {
    // Đóng hẳn hộp hiện tại trước: `Modal` trả focus về nút mở, để hộp tạo không gian ghi nhớ đúng nút đó.
    flushSync(onClose);
    openCreate({ kind: "space" });
  };
  return (
    <div className="flex flex-col items-center px-2 py-6 text-center">
      <p className="text-sm font-medium">Bạn chưa có không gian nào</p>
      <p className="mb-5 mt-2 max-w-sm text-sm leading-6 text-muted">{description}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Đóng
        </button>
        <button type="button" onClick={createSpace} className={primaryButton}>
          Tạo không gian
        </button>
      </div>
    </div>
  );
}
