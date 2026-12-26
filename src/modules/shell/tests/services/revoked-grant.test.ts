import { describe, expect, it } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/dates/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/google/drive-files";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/google/gmail";
import { forgetDisconnected, revokedGrantKind, type RevokedGrantKind } from "../../services/revoked-grant";

const BOTH = { driveConnected: true, calendarConnected: true, gmailConnected: false };
const NONE = { driveConnected: false, calendarConnected: false, gmailConnected: false };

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
    expect(revokedGrantKind(driveError, { driveConnected: false, calendarConnected: true, gmailConnected: false })).toBeNull();
    expect(revokedGrantKind(calendarError, { driveConnected: true, calendarConnected: false, gmailConnected: false })).toBeNull();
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

describe("forgetDisconnected", () => {
  const both = new Set<RevokedGrantKind>(["drive", "calendar"]);

  it("giữ nguyên các loại viewer vẫn kết nối", () => {
    expect([...forgetDisconnected(both, BOTH)].sort()).toEqual(["calendar", "drive"]);
  });

  it("bỏ loại viewer không còn kết nối", () => {
    expect([...forgetDisconnected(both, { driveConnected: false, calendarConnected: true, gmailConnected: false })]).toEqual(["calendar"]);
    expect([...forgetDisconnected(both, { driveConnected: true, calendarConnected: false, gmailConnected: false })]).toEqual(["drive"]);
    expect(forgetDisconnected(both, NONE).size).toBe(0);
  });

  it("trả Set mới, không sửa Set cũ", () => {
    const input = new Set<RevokedGrantKind>(["drive"]);
    const result = forgetDisconnected(input, NONE);
    expect(result).not.toBe(input);
    expect([...input]).toEqual(["drive"]);
  });

  it("Set rỗng vẫn trả Set rỗng mới", () => {
    const input = new Set<RevokedGrantKind>();
    const result = forgetDisconnected(input, NONE);
    expect(result).not.toBe(input);
    expect(result.size).toBe(0);
  });
});

describe("Gmail", () => {
  const gmailError = { status: 403, code: GMAIL_NOT_CONNECTED_CODE };
  const WITH_GMAIL = { driveConnected: false, calendarConnected: false, gmailConnected: true };

  it("nhận ra lỗi gmail khi viewer đã kết nối Gmail; chưa kết nối thì null", () => {
    expect(revokedGrantKind(gmailError, WITH_GMAIL)).toBe("gmail");
    expect(revokedGrantKind(gmailError, NONE)).toBeNull();
  });

  it("quên loại gmail khi viewer ngắt kết nối, giữ khi còn kết nối", () => {
    const announced = new Set<RevokedGrantKind>(["gmail", "drive"]);
    expect([...forgetDisconnected(announced, WITH_GMAIL)]).toEqual(["gmail"]);
    expect(forgetDisconnected(announced, NONE).size).toBe(0);
  });
});
