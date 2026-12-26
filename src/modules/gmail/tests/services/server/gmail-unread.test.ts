import { beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleNotConnectedError } from "@/core/google/oauth/client";
import { getUnreadMailCount, type GmailLabelsClient, type GmailUnreadDeps } from "../../../services/server/gmail-unread";

vi.mock("@/core/google/oauth/granted-scopes", () => ({ hasGoogleScope: vi.fn() }));
vi.mock("@/core/google/oauth/client", async () => {
  class GoogleNotConnectedError extends Error {
    constructor() {
      super("not connected");
      this.name = "GoogleNotConnectedError";
    }
  }
  return { GoogleNotConnectedError, getGoogleAuth: vi.fn() };
});

const USER = "user-1";
const SECRET = "ya29.SECRET-TOKEN";

function setup(overrides: Partial<GmailUnreadDeps> = {}) {
  const get = vi.fn<GmailLabelsClient["users"]["labels"]["get"]>(async () => ({ data: { id: "INBOX", messagesUnread: 7 } }));
  const deps: GmailUnreadDeps = {
    hasGmailScope: vi.fn(async () => true),
    getGmail: vi.fn(async () => ({ users: { labels: { get } } })),
    ...overrides,
  };
  return { deps, get };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("getUnreadMailCount", () => {
  it("có scope → gọi labels.get cho INBOX của 'me' và trả messagesUnread", async () => {
    const { deps, get } = setup();

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "ok", unread: 7 });

    expect(deps.hasGmailScope).toHaveBeenCalledWith(USER);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0]?.[0]).toEqual({ userId: "me", id: "INBOX" });
    expect(get.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("0 thư chưa đọc vẫn là ok (không nhầm với chưa kết nối)", async () => {
    const { deps } = setup();
    vi.mocked(deps.getGmail).mockResolvedValue({ users: { labels: { get: async () => ({ data: { messagesUnread: 0 } }) } } });

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "ok", unread: 0 });
  });

  it("chưa có scope → not_connected, không tạo client Gmail (không nạp googleapis)", async () => {
    const { deps } = setup({ hasGmailScope: vi.fn(async () => false) });

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "not_connected" });
    expect(deps.getGmail).not.toHaveBeenCalled();
  });

  it("GoogleNotConnectedError → not_connected, không log", async () => {
    const { deps } = setup({ getGmail: vi.fn(async () => Promise.reject(new GoogleNotConnectedError())) });

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "not_connected" });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("phản hồi không có messagesUnread hợp lệ → error + một dòng log", async () => {
    const { deps } = setup();
    vi.mocked(deps.getGmail).mockResolvedValue({ users: { labels: { get: async () => ({ data: { id: "INBOX" } }) } } });

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "error" });
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it("Gmail 500 → error, log một dòng chỉ có userId + loại lỗi, không lộ token / message", async () => {
    const failure = Object.assign(new Error(`boom ${SECRET}`), { name: "GaxiosError", status: 500, code: "500" });
    const { deps } = setup({ getGmail: vi.fn(async () => ({ users: { labels: { get: async () => Promise.reject(failure) } } })) });

    await expect(getUnreadMailCount(USER, deps)).resolves.toEqual({ status: "error" });

    expect(console.error).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain(USER);
    expect(logged).not.toContain(SECRET);
  });

  it("quá hạn tổng → error, huỷ signal đang bay", async () => {
    vi.useFakeTimers();
    try {
      let seen: AbortSignal | undefined;
      const { deps } = setup({
        totalTimeoutMs: 50,
        getGmail: vi.fn(async () => ({
          users: {
            labels: {
              get: (_params: unknown, options?: { signal?: AbortSignal }) => {
                seen = options?.signal;
                return new Promise<never>(() => undefined);
              },
            },
          },
        })),
      });

      const pending = getUnreadMailCount(USER, deps);
      await vi.advanceTimersByTimeAsync(60);

      await expect(pending).resolves.toEqual({ status: "error" });
      expect(seen?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
