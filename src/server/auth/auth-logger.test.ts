import { inspect } from "node:util";
import { Auth, type AuthConfig } from "@auth/core";
import type { Adapter } from "@auth/core/adapters";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logAuthError } from "./auth-logger";

const EMAIL = "nguoi.dung@example.com";
const NAME = "Tran Thi Bi Mat";
const TOKEN = "ya29.token-bi-mat";
const SESSION_TOKEN = "phien-bi-mat-0123456789";
const SECRETS = [EMAIL, NAME, TOKEN, SESSION_TOKEN];

const CONSOLE_METHODS = ["error", "warn", "log", "info", "debug"] as const;

let lines: string[] = [];

beforeEach(() => {
  lines = [];
  for (const method of CONSOLE_METHODS) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => (typeof arg === "string" ? arg : inspect(arg, { depth: Infinity }))).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Lỗi adapter kiểu Prisma: message lặp lại tham số truy vấn, kèm một dòng giả dạng frame. */
function leakyError(sessionToken: string): Error {
  const message = `lookup ${EMAIL} ${NAME} token=${TOKEN} session=${sessionToken}\n    at fake (${EMAIL}:1:1)`;
  return Object.assign(new Error(message), { name: "PrismaClientKnownRequestError", code: "P2025" });
}

/** Đủ mọi phương thức Auth.js đòi cho session "database"; thiếu một cái là adapter không được gọi. */
function createFakeAdapter() {
  const getSessionAndUser = vi.fn((sessionToken: string): never => {
    throw leakyError(sessionToken);
  });
  const adapter: Adapter = {
    createUser: vi.fn(),
    getUser: vi.fn(),
    getUserByEmail: vi.fn(),
    getUserByAccount: vi.fn(),
    updateUser: vi.fn(),
    linkAccount: vi.fn(),
    createSession: vi.fn(),
    getSessionAndUser,
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
  };
  return { adapter, getSessionAndUser };
}

/** Chạy `Auth` thật. Config dựng mới mỗi lần vì `setLogger` ghi ngược vào object config. */
async function requestSession(logger?: AuthConfig["logger"]) {
  const { adapter, getSessionAndUser } = createFakeAdapter();
  const request = new Request("http://localhost:3000/api/auth/session", {
    headers: { cookie: `authjs.session-token=${SESSION_TOKEN}` },
  });
  await Auth(request, {
    basePath: "/api/auth",
    secret: "x".repeat(32),
    trustHost: true,
    session: { strategy: "database" },
    providers: [],
    adapter,
    ...(logger ? { logger } : {}),
  });
  expect(getSessionAndUser).toHaveBeenCalledWith(SESSION_TOKEN);
  return lines.join("\n");
}

describe("logAuthError qua @auth/core thật", () => {
  it("không để lộ email, tên, token khi adapter ném lỗi", async () => {
    const output = await requestSession({ error: logAuthError });

    for (const secret of SECRETS) expect(output).not.toContain(secret);
    expect(output).not.toContain("at fake");
  });

  it("vẫn giữ loại lỗi Auth.js, tên / mã lỗi gốc và vị trí trong code", async () => {
    const output = await requestSession({ error: logAuthError });

    expect(output).toContain("[auth][error]");
    expect(output).toContain("AdapterError");
    expect(output).toContain("PrismaClientKnownRequestError");
    expect(output).toContain("P2025");
    expect(output).toMatch(/at .*auth-logger\.test\.ts:\d+:\d+/);
  });

  // Đối chứng: nếu test này đỏ thì các khẳng định "không chứa" ở trên không còn chứng minh được gì.
  it("đối chứng: logger mặc định của Auth.js làm lộ cả bốn giá trị", async () => {
    const output = await requestSession();

    for (const secret of SECRETS) expect(output).toContain(secret);
  });
});

describe("logAuthError", () => {
  // Cùng hình dạng với `EventError` mà Auth.js dựng khi một hàm trong `events` ném lỗi.
  it("chỉ in loại lỗi và lỗi gốc, bỏ message cùng mọi field khác trong cause", () => {
    const error = Object.assign(new Error(`event ${EMAIL}`, { cause: { err: leakyError(SESSION_TOKEN), profile: NAME } }), {
      type: "EventError",
    });

    logAuthError(error);

    expect(console.error).toHaveBeenCalledExactlyOnceWith("[auth][error]", {
      type: "EventError",
      cause: expect.objectContaining({ name: "PrismaClientKnownRequestError", code: "P2025" }),
    });
    for (const secret of SECRETS) expect(lines.join("\n")).not.toContain(secret);
  });
});
