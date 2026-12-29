/** Tiêu đề trang Hôm nay, vd "Thứ Ba, 29 tháng 12". */
export function heroDateLabel(now: Date): string {
  return now.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
}

/** `eventCount = null`: chưa biết lịch (đang tải, lỗi, chưa kết nối). */
export function todaySummary(openTasks: number, eventCount: number | null): string {
  const events = eventCount ? `${eventCount} lịch hẹn` : "";
  if (openTasks === 0) return events ? `Hết việc phải xong hôm nay. Còn ${events}.` : "Hết việc phải xong hôm nay.";
  return `Còn ${openTasks} việc cần xong${events ? ` và ${events}` : ""}.`;
}
