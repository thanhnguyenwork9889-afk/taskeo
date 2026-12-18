"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ATTACHED_LABEL } from "@/shared/constants/labels";
import { buildAttachFileBody, postAttachFile } from "../services/attach-doc-api";
import { attachErrorMessage, attachOpenErrorMessage, type AttachPhase } from "../services/attach-doc-state";
import { invalidateDriveFileLists } from "../services/invalidate-drive-files";
import { isOutcomeUnknown } from "../services/create-doc-state";
import { invalidatePlacementOnMissing } from "../services/placement-lists";
import { useUI } from "@/shared/components/layout/ui-context";
import { useDrivePicker } from "./use-drive-picker";

// Luồng "Chọn từ Google Drive" của hộp thoại gắn file (T018, configured). Phần Picker (nạp script, token,
// pha, hủy, unmount) ở `use-drive-picker.ts` (tách ở T033); ở đây chỉ còn việc gửi file đã chọn tới
// `POST /api/files/attach` (tạo lối tắt), làm mới mọi danh sách file Drive (kể cả Ctrl+K, T037), báo và đóng
// hộp thoại.

/** Không gian / dự án ghi lại lúc bấm nút; `projectId` rỗng = không gắn dự án. */
export interface AttachTarget {
  spaceId: string;
  projectId: string;
}

interface UseAttachDocOptions {
  /** Gắn xong: đóng hộp thoại (`onClose` gốc, không kiểm `busy`). */
  onDone: () => void;
}

export interface AttachDoc {
  phase: AttachPhase;
  error: string | null;
  /** Gọi từ sự kiện bấm nút; `target` là lựa chọn lúc bấm, không đổi theo ô sau đó. */
  choose: (target: AttachTarget) => void;
  /** Hủy lượt đang nạp script / lấy token (pha `loading`). */
  cancel: () => void;
}

export function useAttachDoc({ onDone }: UseAttachDocOptions): AttachDoc {
  const { notify } = useUI();
  const queryClient = useQueryClient();
  // Không có tên file = lỗi trước khi gửi gắn.
  const picker = useDrivePicker({
    errorMessage: (error, fileName) =>
      fileName === undefined ? attachOpenErrorMessage(error) : attachErrorMessage(error, fileName),
  });

  const choose = (target: AttachTarget) => {
    picker.choose(
      async (picked) => {
        const body = buildAttachFileBody({ driveFileId: picked.id, ...target });
        const file = await postAttachFile(body).catch((error: unknown) => {
          invalidatePlacementOnMissing(queryClient, error);
          if (isOutcomeUnknown(error)) void invalidateDriveFileLists(queryClient);
          throw error;
        });
        // Lối tắt đã tạo: làm mới danh sách kể cả khi hộp thoại đã bị gỡ.
        void invalidateDriveFileLists(queryClient);
        return file;
      },
      (file) => {
        notify(`${ATTACHED_LABEL} “${file.name}”`);
        onDone();
      },
    );
  };

  return { phase: picker.phase, error: picker.error, choose, cancel: picker.cancel };
}
