import "server-only";
import { after } from "next/server";
import { summarizeError } from "@/core/error-summary";
import { reportServerError } from "../monitoring/report-server-error";

/** Chuỗi lỗi của `after()` ngoài request scope (node_modules/next/dist/server/after/after.js); ghim bằng after-response.real.test.ts. */
export const OUTSIDE_SCOPE_MESSAGE = "`after` was called outside a request scope";

/**
 * Chạy việc nền và giữ nó sống tới khi xong dù response đã trả về (`after()` của Next, vd. serverless
 * có thể dừng hàm ngay sau response). Promise trả về **không bao giờ reject**: lỗi của `task` được
 * log (chỉ tên/mã/frame, không message) với `context` và gửi Sentry. Ngoài request scope (script, test, job nền)
 * `after()` ném: bỏ qua im lặng vì tiến trình không bị cắt. Lỗi khác của `after()` được log và gửi, không ném.
 */
export function keepAliveAfterResponse(task: () => Promise<void>, context: string): Promise<void> {
  const running = Promise.resolve()
    .then(task)
    .catch((error: unknown) => {
      console.error(context, summarizeError(error));
      reportServerError(error, context);
    });
  try {
    after(running);
  } catch (error) {
    if (!(error instanceof Error && error.message.includes(OUTSIDE_SCOPE_MESSAGE))) {
      console.error(context, summarizeError(error));
      reportServerError(error, context);
    }
  }
  return running;
}
