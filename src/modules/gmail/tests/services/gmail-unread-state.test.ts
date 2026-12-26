import { describe, expect, it } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/google/gmail";
import { gmailErrorInfo, gmailViewState, isGmailNotConnectedError } from "../../services/gmail-unread-state";

const base = { isDemo: false, gmailConnected: true, status: "success", error: null, hasData: true } as const;

describe("gmailViewState", () => {
  it("demo thắng mọi thứ khác", () => {
    expect(gmailViewState({ ...base, isDemo: true })).toBe("demo");
    expect(gmailViewState({ ...base, isDemo: true, gmailConnected: false })).toBe("demo");
  });

  it("chưa cấp quyền theo phiên → connect", () => {
    expect(gmailViewState({ ...base, gmailConnected: false, status: "pending", hasData: false })).toBe("connect");
  });

  it("API báo 403 gmail_not_connected giữa phiên → connect (kể cả khi phiên còn nghĩ là đã kết nối)", () => {
    const error = new ApiEnvelopeError("x", 403, GMAIL_NOT_CONNECTED_CODE);
    expect(gmailViewState({ ...base, status: "error", error, hasData: false })).toBe("connect");
  });

  it("đang tải, chưa có dữ liệu → loading", () => {
    expect(gmailViewState({ ...base, status: "pending", hasData: false })).toBe("loading");
  });

  it("lỗi khi chưa có dữ liệu → error; có dữ liệu cũ mà làm mới lỗi → vẫn ready", () => {
    expect(gmailViewState({ ...base, status: "error", error: new Error("x"), hasData: false })).toBe("error");
    expect(gmailViewState({ ...base, status: "error", error: new Error("x"), hasData: true })).toBe("ready");
  });

  it("có dữ liệu → ready", () => {
    expect(gmailViewState(base)).toBe("ready");
  });
});

describe("isGmailNotConnectedError / gmailErrorInfo", () => {
  it("chỉ 403 + đúng mã mới là chưa kết nối", () => {
    expect(isGmailNotConnectedError(new ApiEnvelopeError("x", 403, GMAIL_NOT_CONNECTED_CODE))).toBe(true);
    expect(isGmailNotConnectedError(new ApiEnvelopeError("x", 403, "khac"))).toBe(false);
    expect(isGmailNotConnectedError(new ApiEnvelopeError("x", 502, GMAIL_NOT_CONNECTED_CODE))).toBe(false);
    expect(isGmailNotConnectedError(new Error("x"))).toBe(false);
  });

  it("401 → câu hết phiên, không thử lại; 4xx khác → không thử lại; 5xx / lỗi mạng → thử lại", () => {
    expect(gmailErrorInfo(new ApiEnvelopeError("x", 401))).toMatchObject({ canRetry: false, message: expect.stringContaining("hết hạn") });
    expect(gmailErrorInfo(new ApiEnvelopeError("Sai rồi", 400))).toEqual({ message: "Sai rồi", canRetry: false });
    expect(gmailErrorInfo(new ApiEnvelopeError("x", 502)).canRetry).toBe(true);
    expect(gmailErrorInfo(new TypeError("Failed to fetch")).canRetry).toBe(true);
  });
});
