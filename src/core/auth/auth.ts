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

/** Auth.js chỉ ghi bảng Account ở lần đăng nhập đầu (linkAccount). */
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
    // Chặn gắn tài khoản Google thứ hai, chạy trước khi ghi DB.
    signIn: guardSignIn,
    // Phiên tới được client: không đưa token / sessionToken / Account vào.
    session: sessionWithUserId,
  },
  // `error` cũng về /login: trang lỗi mặc định của Auth.js là tiếng Anh và không có đường quay lại.
  pages: { signIn: "/login", error: "/login" },
  // Chỉ thay `error` (auth-logger.ts). Không khai `debug`: Auth.js sẽ gọi nó kể cả khi debug đang tắt, mà
  // tham số debug chứa token.
  logger: { error: logAuthError },
  // Tắt redirect proxy. Phải là "" chứ không bỏ trống: Auth.js sẽ tự đọc AUTH_REDIRECT_PROXY_URL (`??=`), và
  // một biến còn sót trên môi trường sẽ đưa mã OAuth qua host khác.
  redirectProxyUrl: "",
  providers: [
    Google({
      authorization: { params: GOOGLE_AUTHORIZATION_PARAMS },
    }),
  ],
});
