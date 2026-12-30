"use client";

import dynamic from "next/dynamic";
import { cx, linkButton } from "@/shared/components/ui/styles";
import type { TextSaveResult } from "@/shared/utils/text-save";
import type { UploadImage } from "./image-uploads";

export interface FieldImages {
  /** Có giá trị = chưa gắn hình được, và đây là lý do để báo cho người dùng. */
  unavailable?: string;
  /** Tải một hình lên, trả `src` để chèn; lỗi ném ra mang câu báo tiếng Việt. */
  upload: UploadImage;
}

export interface RichTextFieldProps {
  /** Tên ô cho trình đọc màn hình. */
  label: string;
  /** Markdown trong workspace; có thể là bản lạc quan của chính lần lưu đang chạy. */
  value: string;
  draftKey: string;
  maxLength: number;
  placeholder?: string;
  images: FieldImages;
  /** Mô tả mới nhất, gọi được cả khi ô đã đóng (hình tải xong muộn); `undefined` = bản ghi không còn. */
  latest: () => string | undefined;
  save: (markdown: string) => Promise<TextSaveResult>;
}

export function RichTextSkeleton() {
  return <div role="status" aria-label="Đang tải mô tả" className="h-48 animate-pulse rounded-lg bg-brand-soft motion-reduce:animate-none" />;
}

/** Không tải được phần editor (mất mạng, vừa có bản mới): vẫn đọc được mô tả. */
function RichTextUnavailable({ value }: RichTextFieldProps) {
  return (
    <div>
      <p className="whitespace-pre-wrap break-words text-sm leading-6">{value}</p>
      <p role="alert" className="mt-2 text-sm text-red-700">
        Không tải được khung soạn thảo.{" "}
        <button type="button" onClick={() => window.location.reload()} className={cx(linkButton, "underline")}>
          Tải lại trang
        </button>
      </p>
    </div>
  );
}

/** Ô mô tả có định dạng. Tải riêng để thư viện editor không nằm trong JS đầu của trang. */
export const RichTextField = dynamic<RichTextFieldProps>(
  // Bắt lỗi tại đây: để ném ra thì mất mạng hay deploy mới (chunk cũ 404) làm sập cả trang.
  () => import("./rich-text-editor").then((module) => module.RichTextEditor, () => RichTextUnavailable),
  { ssr: false, loading: RichTextSkeleton },
);
