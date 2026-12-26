"use client";

import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { invalidateDriveFileLists } from "../../services/files/invalidate-drive-files";
import { useUI } from "@/shared/components/layout/ui-context";
import { unlinkedMessage } from "@/shared/constants/labels";
import type { DriveFileItem } from "@/shared/types";
import { unlinkDriveFile } from "../../services/files/drive-files-api";
import { unlinkErrorMessage, unlinkErrorRefreshesList } from "../../services/files/unlink-drive-file-state";

// Bỏ gắn lối tắt Drive ở khối file theo phạm vi, chỉ chế độ configured.

type UnlinkTarget = Pick<DriveFileItem, "id" | "name">;

/** Key của mutation, để `useMutationState` gom id đang gửi của mọi lượt (bấm nhiều dòng cùng lúc). */
const UNLINK_MUTATION_KEY = ["unlink-drive-file"] as const;

interface UnlinkDriveFile {
  /** Gửi bỏ gắn; kết quả báo qua toast. */
  unlink: (file: UnlinkTarget) => void;
  /** Id các lối tắt đang gửi — chỉ nút của các dòng này bị khoá. */
  pendingIds: readonly string[];
}

export function useUnlinkDriveFile(): UnlinkDriveFile {
  const { notify } = useUI();
  const queryClient = useQueryClient();
  // Trả về promise để mutation chờ refetch xong mới hết `pending`: nút giữ khoá cho đến khi dòng đã gỡ biến
  // khỏi danh sách, tránh bấm lần hai ra toast 404 trái với toast thành công.
  const refresh = () => invalidateDriveFileLists(queryClient);
  const mutation = useMutation({
    mutationKey: UNLINK_MUTATION_KEY,
    mutationFn: (file: UnlinkTarget) => unlinkDriveFile(file.id),
    onSuccess: async (_data, file) => {
      notify(unlinkedMessage(file.name));
      await refresh();
    },
    onError: async (error) => {
      notify(unlinkErrorMessage(error));
      if (unlinkErrorRefreshesList(error)) await refresh();
    },
  });
  const pendingIds = useMutationState({
    filters: { mutationKey: UNLINK_MUTATION_KEY, status: "pending" },
    select: (entry) => (entry.state.variables as UnlinkTarget | undefined)?.id ?? "",
  });
  return { unlink: (file) => mutation.mutate(file), pendingIds };
}
