import "server-only";
import { summarizeAuthError } from "@/core/error-summary";
import { isReported, markReported } from "../monitoring/reported-mark";
import { reportServerError } from "../monitoring/report-server-error";

const CONTEXT = "[auth][error]";
/** Chặn chuỗi `cause.err` vòng lặp; Auth.js chỉ bọc vài lớp. */
const MAX_CAUSE_DEPTH = 5;

/**
 * Loại lỗi do người gọi gây ra (ai cũng tạo được, dễ cạn quota): `clientErrors` của
 * `@auth/core/errors` và `UnknownAction` (URL / method lạ dưới /api/auth). Nhận theo `type`.
 */
const CALLER_ERROR_TYPES: ReadonlySet<unknown> = new Set([
  "AccessDenied",
  "AccountNotLinked",
  "CredentialsSignin",
  "InvalidCallbackUrl",
  "MissingCSRF",
  "OAuthAccountNotLinked",
  "OAuthCallbackError",
  "UnknownAction",
  "Verification",
  "WebAuthnVerificationError",
]);

function isCallerError(error: Error): boolean {
  const { type } = error as { type?: unknown };
  if (!CALLER_ERROR_TYPES.has(type)) return false;
  // `signIn` callback ném (vd DB hỏng) cũng thành AccessDenied, có lỗi gốc trong `cause.err`.
  return type !== "AccessDenied" || rootError(error) === error;
}

/**
 * Lỗi gốc nằm ở đáy chuỗi `cause.err` của Auth.js (vd `SessionTokenError` → `AdapterError` → lỗi
 * Prisma). Không có thì là chính lỗi nhận vào.
 */
function rootError(error: Error): Error {
  let current = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    const inner = (current.cause as { err?: unknown } | null | undefined)?.err;
    if (!(inner instanceof Error)) break;
    current = inner;
  }
  return current;
}

/**
 * Gửi lỗi gốc để Sentry có tên, mã lỗi và stack thật (AuthError không mang mã, `cause` của nó
 * không phải `Error` nên Sentry không đi tiếp được). Auth.js có thể gọi logger nhiều lần cho cùng
 * một lỗi, và ném tiếp AuthError ra `onRequestError` (signIn server action): đánh dấu cả hai.
 */
function reportOnce(error: Error): void {
  const root = rootError(error);
  const alreadyReported = isReported(root);
  markReported(error);
  if (alreadyReported) return;
  markReported(root);
  reportServerError(root, CONTEXT);
}

/**
 * Thay `logger.error` mặc định của Auth.js: bản mặc định in `message`, stack của lỗi gốc và
 * `JSON.stringify` phần còn lại của `cause`, nên lỗi adapter làm lộ email / tên / token ra log.
 */
export function logAuthError(error: Error): void {
  console.error("[auth][error]", summarizeAuthError(error));
  // Vẫn đánh dấu: signIn server action ném tiếp lỗi này ra `onRequestError`.
  if (isCallerError(error)) markReported(error);
  else reportOnce(error);
}
