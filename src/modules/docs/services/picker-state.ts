// Trạng thái dùng chung của luồng "Chọn từ Google Drive" (T079 R9): `use-drive-picker.ts` (hook dùng chung)
// chỉ phụ thuộc file này, không phụ thuộc logic riêng của hộp thoại gắn file (`attach-doc-state.ts`).

/** Picker trả file sai loại / không có file. */
export const PICKER_INVALID_MESSAGE = "Chỉ gắn được một file Google Docs, Sheets hoặc Slides. Hãy chọn lại.";

/**
 * Pha của luồng chọn + gắn: `loading` = đang nạp script / lấy token (chưa có Picker); `picking` = Picker đang mở;
 * `attaching` = đang gửi.
 */
export type AttachPhase = "idle" | "loading" | "picking" | "attaching";
