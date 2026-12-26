import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { GMAIL_UNREAD_PATH, fetchUnreadMail, shouldRetryGmailUnread, unreadFromBody } from "../../services/gmail-unread-api";
import { GMAIL_UNREAD_QUERY_KEY, GMAIL_UNREAD_STALE_TIME_MS, gmailUnreadQueryOptions } from "../../services/gmail-unread-query";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("unreadFromBody", () => {
  it("lấy số nguyên không âm từ data.unread", () => {
    expect(unreadFromBody({ data: { unread: 0 }, error: null })).toBe(0);
    expect(unreadFromBody({ data: { unread: 31 } })).toBe(31);
  });

  it.each([null, {}, { data: null }, { data: {} }, { data: { unread: "3" } }, { data: { unread: -1 } }, { data: { unread: 1.2 } }, { data: [] }])(
    "sai hình dạng %j → null",
    (body) => {
      expect(unreadFromBody(body)).toBeNull();
    },
  );
});

describe("fetchUnreadMail", () => {
  it("GET /api/gmail/unread rồi trả số", async () => {
    const fetchMock = stubFetch({ data: { unread: 9 }, error: null });

    await expect(fetchUnreadMail()).resolves.toBe(9);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(GMAIL_UNREAD_PATH);
  });

  it("403 kèm mã → ApiEnvelopeError mang status và code", async () => {
    stubFetch({ data: null, error: { message: "Bạn chưa kết nối Gmail", code: "gmail_not_connected" } }, 403);

    await expect(fetchUnreadMail()).rejects.toMatchObject({ status: 403, code: "gmail_not_connected" });
  });

  it("2xx nhưng sai hình dạng → lỗi phản hồi không hợp lệ", async () => {
    stubFetch({ data: { unread: "x" }, error: null });

    await expect(fetchUnreadMail()).rejects.toBeInstanceOf(ApiEnvelopeError);
  });
});

describe("shouldRetryGmailUnread", () => {
  it("4xx không thử lại, 5xx thử lại một lần", () => {
    expect(shouldRetryGmailUnread(0, new ApiEnvelopeError("x", 403))).toBe(false);
    expect(shouldRetryGmailUnread(0, new ApiEnvelopeError("x", 502))).toBe(true);
    expect(shouldRetryGmailUnread(1, new ApiEnvelopeError("x", 502))).toBe(false);
  });
});

describe("gmailUnreadQueryOptions", () => {
  it("chỉ bật khi configured và đã cấp quyền", () => {
    expect(gmailUnreadQueryOptions({ isDemo: false, gmailConnected: true }).enabled).toBe(true);
    expect(gmailUnreadQueryOptions({ isDemo: true, gmailConnected: true }).enabled).toBe(false);
    expect(gmailUnreadQueryOptions({ isDemo: false, gmailConnected: false }).enabled).toBe(false);
  });

  it("key cố định và staleTime 2 phút", () => {
    const options = gmailUnreadQueryOptions({ isDemo: false, gmailConnected: true });
    expect(options.queryKey).toEqual(GMAIL_UNREAD_QUERY_KEY);
    expect(options.staleTime).toBe(GMAIL_UNREAD_STALE_TIME_MS);
  });
});
