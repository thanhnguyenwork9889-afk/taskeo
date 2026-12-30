"use client";

import { useViewer } from "@/shared/components/layout/ui-context";
import type { FieldImages } from "@/shared/components/editor/rich-text-field";
import type { ImageOwner } from "@/shared/schemas";
import { uploadDescriptionImage } from "../../services/images/description-image-api";

const DEMO_REASON = "Bản dùng thử chưa chèn được hình. Đăng nhập và kết nối Google Drive để dùng.";
const NOT_CONNECTED_REASON = "Kết nối Google Drive để chèn hình vào mô tả.";

/** Hình cho ô mô tả của một công việc / dự án. Component gọi hook này phải nằm trong <Suspense>. */
export function useDescriptionImages(owner: ImageOwner): FieldImages {
  const { isDemo, driveConnected } = useViewer();
  const upload = (file: File) => uploadDescriptionImage(owner, file);
  if (isDemo) return { unavailable: DEMO_REASON, upload };
  return driveConnected ? { upload } : { unavailable: NOT_CONNECTED_REASON, upload };
}
