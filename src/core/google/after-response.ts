import "server-only";
import { after } from "next/server";

/**
 * Giữ việc nền sống tới khi xong dù response đã trả về (`after()` của Next, vd. serverless có thể
 * dừng hàm ngay sau response). Ngoài request scope (script, test, job nền) `after()` ném: khi đó
 * tiến trình không bị cắt nên chỉ cần bỏ qua. Trả lại đúng `task` để nơi gọi giữ tham chiếu.
 * `task` phải không bao giờ reject (nơi gọi tự `.catch`).
 */
export function keepAliveAfterResponse(task: Promise<void>): Promise<void> {
  try {
    after(task);
  } catch {
    // Ngoài request scope: không có gì để đăng ký.
  }
  return task;
}
