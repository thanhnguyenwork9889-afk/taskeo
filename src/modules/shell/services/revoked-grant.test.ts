import { describe, expect, it } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { REVOKED_GRANT_MESSAGE, revokedGrantKind } from "./revoked-grant";

const BOTH = { driveConnected: true, calendarConnected: true };
const NONE = { driveConnected: false, calendarConnected: false };

const driveError = { status: 403, code: DRIVE_NOT_CONNECTED_CODE };
const calendarError = { status: 403, code: CALENDAR_NOT_CONNECTED_CODE };

describe("revokedGrantKind", () => {
  it("nhận ra lỗi drive khi đã kết nối Drive", () => {
    expect(revokedGrantKind(driveError, BOTH)).toBe("drive");
  });

  it("nhận ra lỗi calendar khi đã kết nối Calendar", () => {
    expect(revokedGrantKind(calendarError, BOTH)).toBe("calendar");
  });

  it("trả null khi chưa bao giờ kết nối loại đó", () => {
    expect(revokedGrantKind(driveError, NONE)).toBeNull();
    expect(revokedGrantKind(calendarError, NONE)).toBeNull();
    expect(revokedGrantKind(driveError, { driveConnected: false, calendarConnected: true })).toBeNull();
    expect(revokedGrantKind(calendarError, { driveConnected: true, calendarConnected: false })).toBeNull();
  });

  it("chỉ chấp nhận status 403", () => {
    expect(revokedGrantKind({ status: 401, code: DRIVE_NOT_CONNECTED_CODE }, BOTH)).toBeNull();
    expect(revokedGrantKind({ status: 500, code: CALENDAR_NOT_CONNECTED_CODE }, BOTH)).toBeNull();
    expect(revokedGrantKind({ code: DRIVE_NOT_CONNECTED_CODE }, BOTH)).toBeNull();
  });

  it("bỏ qua mã lỗi khác", () => {
    expect(revokedGrantKind({ status: 403, code: "forbidden" }, BOTH)).toBeNull();
    expect(revokedGrantKind({ status: 403 }, BOTH)).toBeNull();
  });

  it.each([null, undefined, "drive_not_connected", 403, [], true])("giá trị lạ %s trả null", (value) => {
    expect(revokedGrantKind(value, BOTH)).toBeNull();
  });

  it("nhận cả instance Error có status và code", () => {
    const error = Object.assign(new Error("x"), { status: 403, code: DRIVE_NOT_CONNECTED_CODE });
    expect(revokedGrantKind(error, BOTH)).toBe("drive");
  });
});

describe("REVOKED_GRANT_MESSAGE", () => {
  it("có câu riêng cho từng loại, nhắc kết nối lại", () => {
    expect(REVOKED_GRANT_MESSAGE.drive).toContain("Google Drive");
    expect(REVOKED_GRANT_MESSAGE.calendar).toContain("Google Calendar");
    expect(REVOKED_GRANT_MESSAGE.drive).toContain("kết nối lại");
    expect(REVOKED_GRANT_MESSAGE.calendar).toContain("kết nối lại");
  });
});
