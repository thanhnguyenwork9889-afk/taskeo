// Quyết định nút "Gắn file từ Drive" làm gì theo chế độ chạy.

type AttachEntryAction = "demo_dialog" | "drive_dialog" | "hidden";

/**
 * Demo: chỉ mở hộp thoại dán liên kết khi nơi gọi có hộp thoại demo, không thì ẩn nút (demo không bao giờ mở
 * hộp thoại Picker).
 */
export function attachEntryAction(isDemo: boolean, hasDemoHandler: boolean): AttachEntryAction {
  if (!isDemo) return "drive_dialog";
  return hasDemoHandler ? "demo_dialog" : "hidden";
}
