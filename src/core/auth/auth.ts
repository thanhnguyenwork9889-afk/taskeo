import "server-only";
import NextAuth, { type Account } from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Adapter, AdapterAccount } from "next-auth/adapters";
import { prisma } from "@/core/db";
import { sessionWithUserId } from "@/core/auth/session-callback";
import { guardSignIn } from "@/core/auth/account-link-data";
import { logAuthError } from "@/core/auth/auth-logger";
import {
  GOOGLE_AUTHORIZATION_PARAMS,
  buildReSignInTokenUpdate,
  encryptAdapterAccountTokens,
} from "@/core/auth/google-tokens";

/** Bọc adapter chuẩn để token Google luôn được mã hoá trước khi ghi vào bảng Account. */
function withEncryptedTokens(adapter: Adapter): Adapter {
  return {
    ...adapter,
    linkAccount: (account: AdapterAccount) => adapter.linkAccount!(encryptAdapterAccountTokens(account)),
  };
}

/**
 * Auth.js chỉ ghi bảng Account ở lần đăng nhập đầu (linkAccount). Khi đăng nhập lại với
 * prompt=consent, Google cấp token mới; lưu lại (đã mã hoá) để refresh token không bị cũ.
 */
async function persistReSignInTokens(account: Account | null, userId: string) {
  const data = buildReSignInTokenUpdate(account, userId);
  if (!account || !data) return;
  try {
    await prisma.account.update({
      where: { provider_providerAccountId: { provider: "google", providerAccountId: account.providerAccountId } },
      data,
    });
  } catch (error: unknown) {
    console.error("Không lưu được token Google khi đăng nhập lại", {
      // Chỉ log tên lỗi: message của Prisma có thể chứa dữ liệu truy vấn (token đã mã hoá).
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: withEncryptedTokens(PrismaAdapter(prisma)),
  events: {
    signIn: ({ user, account, isNewUser }) =>
      isNewUser || !user.id ? undefined : persistReSignInTokens(account ?? null, user.id),
  },
  session: { strategy: "database" },
  callbacks: {
    // Chạy trước khi ghi DB: chặn gắn tài khoản Google thứ hai vào user đang đăng nhập (account-link-data.ts).
    signIn: guardSignIn,
    // Chỉ name/email/image/expires + id; không đưa token, sessionToken hay dữ liệu Account vào phiên (phiên có thể tới client).
    session: sessionWithUserId,
  },
  // `error` cũng về /login: trang lỗi mặc định của Auth.js là tiếng Anh và không có đường quay lại (TC02).
  // Câu báo theo mã nằm ở modules/auth/services/login-error.ts.
  pages: { signIn: "/login", error: "/login" },
  // Chỉ thay `error` (auth-logger.ts). Không khai `warn`: bản mặc định chỉ in mã cảnh báo. Không khai
  // `debug`: Auth.js sẽ gọi nó kể cả khi debug đang tắt, mà tham số debug chứa token.
  logger: { error: logAuthError },
  // Tắt redirect proxy. Phải là "" chứ không bỏ trống: Auth.js sẽ tự đọc AUTH_REDIRECT_PROXY_URL (`??=`),
  // và một biến còn sót trên môi trường sẽ đưa mã OAuth qua host khác.
  redirectProxyUrl: "",
  providers: [
    Google({
      // Chỉ scope đăng nhập + offline/consent; lý do xem google-tokens.ts.
      authorization: { params: GOOGLE_AUTHORIZATION_PARAMS },
    }),
  ],
});
