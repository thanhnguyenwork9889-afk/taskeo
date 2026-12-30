"use client";

import { useSyncExternalStore } from "react";
import { textDrafts as drafts } from "@/shared/utils/text-drafts";
import { isRetryableSaveFailure, type TextSaveResult } from "@/shared/utils/text-save";

interface DraftSaveOptions {
  /** Khoá của bản nháp, riêng cho từng bản ghi và từng ô. */
  draftKey: string;
  /** Giá trị trong workspace; có thể là bản lạc quan của chính lần lưu đang chạy. */
  value: string;
  save: (text: string) => Promise<TextSaveResult>;
}

interface DraftSave {
  /** Chữ ô phải hiện khi người dùng không gõ dở: bản nháp nếu có, không thì `value`. */
  settled: string;
  failed: boolean;
  /** Có bản đã lưu khác bản nháp để quay về. */
  canDiscard: boolean;
  /**
   * Gửi chữ. Lưu được hoặc server từ chối → bỏ bản nháp; lỗi thử lại được → giữ bản nháp là "lưu hỏng".
   */
  send: (text: string) => Promise<void>;
  /** Giữ chữ không gửi được như một lần lưu hỏng. */
  keep: (text: string) => void;
  discard: () => void;
}

/** Lưu một ô chữ qua kho bản nháp dùng chung; gọi được cả khi ô đã bị gỡ. */
export function useDraftSave({ draftKey, value, save }: DraftSaveOptions): DraftSave {
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(draftKey), () => undefined);
  return {
    settled: draft?.text ?? value,
    failed: draft?.status === "failed",
    canDiscard: draft !== undefined && draft.text !== value,
    async send(text) {
      const finish = drafts.begin(draftKey, text);
      let failed = true;
      try {
        const result = await save(text);
        failed = !result.ok && isRetryableSaveFailure(result);
      } finally {
        finish(failed ? "failed" : "done");
      }
    },
    keep: (text) => drafts.begin(draftKey, text)("failed"),
    discard: () => drafts.discard(draftKey),
  };
}
