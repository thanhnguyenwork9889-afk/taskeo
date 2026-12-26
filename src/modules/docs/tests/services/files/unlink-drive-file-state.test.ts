import { describe, expect, it } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/google/drive-files";
import { ApiRequestError } from "../../../services/files/drive-files-api";
import { UNLINK_ERROR_MESSAGES, unlinkErrorMessage, unlinkErrorRefreshesList } from "../../../services/files/unlink-drive-file-state";

const notConnected = new ApiRequestError("x", 403, DRIVE_NOT_CONNECTED_CODE);

describe("unlinkErrorMessage", () => {
  it("403 drive_not_connected → chưa kết nối Google Drive", () => {
    expect(unlinkErrorMessage(notConnected)).toBe("Bạn chưa kết nối Google Drive");
  });

  it("404 → đã được bỏ gắn trước đó", () => {
    expect(unlinkErrorMessage(new ApiRequestError("x", 404, "not_found"))).toBe("File này đã được bỏ gắn trước đó");
  });

  it("401 → hết phiên, cùng câu với khối lỗi danh sách", () => {
    expect(unlinkErrorMessage(new ApiRequestError("x", 401, "unauthorized"))).toBe(UNLINK_ERROR_MESSAGES.unauthorized);
    expect(UNLINK_ERROR_MESSAGES.unauthorized).toMatch(/^Phiên đăng nhập đã hết hạn/);
  });

  it.each([
    ["403 không có code", new ApiRequestError("x", 403)],
    ["403 code khác", new ApiRequestError("x", 403, "forbidden")],
    ["400", new ApiRequestError("x", 400)],
    ["503", new ApiRequestError("x", 503)],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["không phải Error", "boom"],
    ["undefined", undefined],
  ])("%s → câu chung thử lại sau", (_label, error) => {
    expect(unlinkErrorMessage(error)).toBe("Không bỏ gắn được file, vui lòng thử lại sau");
  });

  it("không dùng thông điệp kỹ thuật của server", () => {
    expect(unlinkErrorMessage(new ApiRequestError("Google lỗi chi tiết", 500))).not.toContain("Google lỗi chi tiết");
  });
});

describe("unlinkErrorRefreshesList", () => {
  it("404 → làm mới danh sách (lối tắt đã không còn)", () => {
    expect(unlinkErrorRefreshesList(new ApiRequestError("x", 404))).toBe(true);
  });

  it.each([
    ["401", new ApiRequestError("x", 401)],
    ["403 drive_not_connected", notConnected],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["null", null],
  ])("%s → không làm mới", (_label, error) => {
    expect(unlinkErrorRefreshesList(error)).toBe(false);
  });
});

describe("bỏ gắn quá hạn", () => {
  const timeout = new ApiEnvelopeError("x", 0, API_TIMEOUT_CODE);

  it("câu nói file có thể đã được bỏ gắn và danh sách đang tải lại", () => {
    expect(unlinkErrorMessage(timeout)).toBe(
      "File có thể đã được bỏ gắn — máy chủ phản hồi quá lâu, danh sách đang được tải lại.",
    );
  });

  it("làm mới danh sách", () => {
    expect(unlinkErrorRefreshesList(timeout)).toBe(true);
  });
});

describe("bỏ gắn nhận 502: kết quả chưa rõ", () => {
  const badGateway = new ApiRequestError("Google lỗi chi tiết", 502, "drive_error");

  it("câu riêng: Drive lỗi / chậm, file có thể đã được bỏ gắn, không lộ thông điệp server", () => {
    expect(unlinkErrorMessage(badGateway)).toBe(
      "Google Drive đang lỗi hoặc phản hồi chậm. File có thể đã được bỏ gắn — danh sách đang được tải lại.",
    );
  });

  it("làm mới danh sách", () => {
    expect(unlinkErrorRefreshesList(badGateway)).toBe(true);
  });
});
