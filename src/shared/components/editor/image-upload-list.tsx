import { LoaderCircle } from "lucide-react";
import { control, cx } from "@/shared/components/ui/styles";
import type { ImageUpload } from "./image-uploads";

interface ImageUploadListProps {
  uploads: readonly ImageUpload[];
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}

/** Hình đang tải và hình tải hỏng, dưới ô mô tả. */
export function ImageUploadList({ uploads, onRetry, onDismiss }: ImageUploadListProps) {
  return (
    <div role="status" className="text-sm">
      {uploads.map(({ id, file, status, message }) =>
        status === "uploading" ? (
          <p key={id} className="mt-2 flex items-center gap-2 text-muted">
            <LoaderCircle className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
            <span className="min-w-0 break-words">Đang tải hình {file.name}…</span>
          </p>
        ) : (
          <div key={id} className="mt-2 flex flex-wrap items-center gap-x-3 text-red-700">
            <span className="min-w-0 break-words">
              Chưa chèn được hình {file.name}. {message}
            </span>
            <button type="button" onClick={() => onRetry(id)} aria-label={`Tải lại hình ${file.name}`} className={cx(control, "px-2 font-medium underline")}>
              Tải lại
            </button>
            <button type="button" onClick={() => onDismiss(id)} aria-label={`Bỏ hình ${file.name}`} className={cx(control, "px-2 underline")}>
              Bỏ hình
            </button>
          </div>
        ),
      )}
    </div>
  );
}
