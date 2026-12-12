import "server-only";
import { summarizeAuthError } from "@/server/error-summary";

/**
 * Thay `logger.error` mặc định của Auth.js: bản mặc định in `message`, stack của lỗi gốc và
 * `JSON.stringify` phần còn lại của `cause`, nên lỗi adapter làm lộ email / tên / token ra log.
 */
export function logAuthError(error: Error): void {
  console.error("[auth][error]", summarizeAuthError(error));
}
