import { describe, expect, it } from "vitest";
import { DRIVE_NOTICE_CODE, DRIVE_NOTICE_PARAM, cleanedLocation, driveNoticeFromParams, driveNoticeRedirect, internalLocation, searchWithout } from "../../google/drive-notice";

const WRONG_ACCOUNT_MESSAGE = "Bạn đã chọn tài khoản Google khác với tài khoản đang đăng nhập. Hãy chọn đúng tài khoản.";
const DISCONNECTED_MESSAGE = "Đã thu hồi quyền Google của Zest Desk.";
const DISCONNECT_FAILED_MESSAGE = "Không thu hồi được quyền Google. Hãy thử lại.";
const DISCONNECTED_LOCAL_MESSAGE =
  "Đã xoá kết nối Google khỏi Zest Desk, nhưng quyền ở Google vẫn còn. Hãy gỡ quyền Zest Desk ở trang Tài khoản Google (Bảo mật → Ứng dụng bên thứ ba).";

describe("driveNoticeFromParams", () => {
  it("uses the drive query param", () => {
    expect(DRIVE_NOTICE_PARAM).toBe("drive");
  });

  it("returns the wrong-account message for drive=wrong-account", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=wrong-account"))).toBe(WRONG_ACCOUNT_MESSAGE);
  });

  it("returns the disconnected message for drive=disconnected", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=disconnected"))).toBe(DISCONNECTED_MESSAGE);
  });

  it("returns the disconnect-failed message for drive=disconnect-failed", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=disconnect-failed"))).toBe(DISCONNECT_FAILED_MESSAGE);
  });

  it("returns the disconnected-local message for drive=disconnected-local", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=disconnected-local"))).toBe(DISCONNECTED_LOCAL_MESSAGE);
  });

  it("returns null for prototype keys", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=toString"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=__proto__"))).toBeNull();
  });

  it("returns null for other values", () => {
    expect(driveNoticeFromParams(new URLSearchParams("drive=Disconnected"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=disconnect"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=connected"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=disconnected_local"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=local"))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive="))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("drive=%20wrong-account%20"))).toBeNull();
  });

  it("returns null when the param is missing", () => {
    expect(driveNoticeFromParams(new URLSearchParams(""))).toBeNull();
    expect(driveNoticeFromParams(new URLSearchParams("type=task"))).toBeNull();
  });
});

describe("searchWithout", () => {
  it("drops the key and keeps other params in order, with a leading ?", () => {
    const params = new URLSearchParams("type=task&drive=wrong-account&q=a%20b");
    expect(searchWithout(params, "drive")).toBe("?type=task&q=a+b");
  });

  it("returns an empty string when only the key was present", () => {
    expect(searchWithout(new URLSearchParams("drive=wrong-account"), "drive")).toBe("");
  });

  it("returns an empty string for empty params", () => {
    expect(searchWithout(new URLSearchParams(""), "drive")).toBe("");
  });

  it("drops every occurrence of a repeated key", () => {
    expect(searchWithout(new URLSearchParams("drive=a&x=1&drive=b"), "drive")).toBe("?x=1");
  });

  it("does not mutate the input", () => {
    const params = new URLSearchParams("type=task&drive=wrong-account");
    searchWithout(params, "drive");
    expect(params.toString()).toBe("type=task&drive=wrong-account");
  });
});

describe("cleanedLocation", () => {
  it("keeps a normal pathname and drops the drive param", () => {
    expect(cleanedLocation("/items", new URLSearchParams("type=task&drive=wrong-account"))).toBe("/items?type=task");
    expect(cleanedLocation("/", new URLSearchParams("drive=wrong-account"))).toBe("/");
  });

  it("falls back to / for protocol-relative pathnames", () => {
    expect(cleanedLocation("//evil.com/x", new URLSearchParams("drive=wrong-account&q=1"))).toBe("/?q=1");
    expect(cleanedLocation("/\\evil", new URLSearchParams("drive=wrong-account"))).toBe("/");
  });

  it("falls back to / for empty or relative pathnames", () => {
    expect(cleanedLocation("", new URLSearchParams("drive=wrong-account"))).toBe("/");
    expect(cleanedLocation("evil.com", new URLSearchParams("drive=wrong-account&q=1"))).toBe("/?q=1");
  });

  it("does not mutate the input", () => {
    const params = new URLSearchParams("type=task&drive=wrong-account");
    cleanedLocation("//evil.com", params);
    expect(params.toString()).toBe("type=task&drive=wrong-account");
  });
});

describe("internalLocation", () => {
  it("keeps a normal pathname and appends the search string", () => {
    expect(internalLocation("/tasks", "?due=overdue")).toBe("/tasks?due=overdue");
    expect(internalLocation("/tasks", "")).toBe("/tasks");
    expect(internalLocation("/", "")).toBe("/");
  });

  it("falls back to / for pathnames that could be read as an external URL", () => {
    expect(internalLocation("//evil.com/x", "?q=1")).toBe("/?q=1");
    expect(internalLocation("/\\evil", "")).toBe("/");
  });

  it("falls back to / for empty or relative pathnames", () => {
    expect(internalLocation("", "")).toBe("/");
    expect(internalLocation("evil.com", "?q=1")).toBe("/?q=1");
  });

  it("is the guard cleanedLocation uses", () => {
    const params = new URLSearchParams("type=task&drive=wrong-account");
    expect(cleanedLocation("//evil.com/x", params)).toBe(internalLocation("//evil.com/x", searchWithout(params, DRIVE_NOTICE_PARAM)));
  });
});

describe("DRIVE_NOTICE_CODE / driveNoticeRedirect", () => {
  it("giữ nguyên bốn mã đã dùng trên URL", () => {
    expect(DRIVE_NOTICE_CODE).toStrictEqual({
      wrongAccount: "wrong-account",
      disconnected: "disconnected",
      disconnectFailed: "disconnect-failed",
      disconnectedLocal: "disconnected-local",
    });
  });

  it("driveNoticeRedirect dựng /?drive=<mã> cho từng mã", () => {
    expect(driveNoticeRedirect(DRIVE_NOTICE_CODE.wrongAccount)).toBe("/?drive=wrong-account");
    expect(driveNoticeRedirect(DRIVE_NOTICE_CODE.disconnectedLocal)).toBe("/?drive=disconnected-local");
  });

  it.each(Object.values(DRIVE_NOTICE_CODE))("mỗi mã (%s) có câu thông báo khác rỗng và qua được driveNoticeFromParams", (code) => {
    const params = new URLSearchParams(`drive=${code}`);
    expect(driveNoticeFromParams(params)).toMatch(/\S/);
  });
});

describe("internalLocation · ký tự điều khiển", () => {
  it.each(["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/a\u0000b", "/a\u007fb"])("%j → về /", (pathname) => {
    expect(internalLocation(pathname, "?q=1")).toBe("/?q=1");
  });

  it("đường dẫn thường không bị ảnh hưởng", () => {
    expect(internalLocation("/docs/a b", "")).toBe("/docs/a b");
  });
});
