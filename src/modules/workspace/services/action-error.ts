import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { DUPLICATE_STATUS, type WorkspaceActionFailure } from "../store/workspace-context";

/** Nơi hộp thoại hiện lỗi của một thao tác ghi: ô Tên, dòng lỗi chung của form, hoặc không hiện. */
export type ActionErrorPlacement = "name" | "form" | null;

/**
 * Lỗi nào hộp thoại hiện tại chỗ (T029 · R10, R11). Lỗi API đã có toast của provider (`onError`),
 * hiện thêm tại chỗ là báo hai lần — trừ 409 trùng tên: gắn vào ô Tên để người dùng biết sửa ô nào
 * (demo cũng trả 409 cho tên dự án trùng). Lỗi không có `status` xảy ra trước khi gửi (tên trống,
 * không thấy bản ghi…), không có toast nào → hiện ở form. Ghi quá hạn phía client (`status` 0, T066)
 * cũng hiện ở form dù đã có toast: hộp thoại còn mở và bấm lại được, câu "có thể đã được lưu" phải ở
 * lại sau khi toast tắt để không mời tạo trùng. Rẽ nhánh theo mã, không so chuỗi thông điệp.
 */
export function actionErrorPlacement(failure: Pick<WorkspaceActionFailure, "status" | "code">): ActionErrorPlacement {
  if (failure.status === DUPLICATE_STATUS) return "name";
  if (failure.status === undefined) return "form";
  if (failure.status === 0 && failure.code === API_TIMEOUT_CODE) return "form";
  return null;
}
