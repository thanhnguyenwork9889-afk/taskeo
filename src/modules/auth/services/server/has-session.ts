import "server-only";
import { getApiUserId } from "@/core/auth/session";

/** Request hiện tại còn phiên đăng nhập hay không (demo / cấu hình thiếu → `false`). */
export async function hasSession(): Promise<boolean> {
  return (await getApiUserId()).ok;
}
