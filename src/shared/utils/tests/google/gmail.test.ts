import { describe, expect, it } from "vitest";
import { GMAIL_UNREAD_DISPLAY_CAP, unreadFromLabel, unreadLabel } from "../../google/gmail";

describe("unreadFromLabel", () => {
  it.each([0, 1, 42, 123456])("messagesUnread = %i → số đó", (count) => {
    expect(unreadFromLabel({ id: "INBOX", messagesUnread: count })).toBe(count);
  });

  it.each([
    ["thiếu messagesUnread", { id: "INBOX" }],
    ["chuỗi số", { messagesUnread: "5" }],
    ["số âm", { messagesUnread: -1 }],
    ["số lẻ", { messagesUnread: 1.5 }],
    ["NaN", { messagesUnread: Number.NaN }],
    ["Infinity", { messagesUnread: Number.POSITIVE_INFINITY }],
    ["null", { messagesUnread: null }],
  ])("%s → null (không đoán là 0)", (_label, label) => {
    expect(unreadFromLabel(label)).toBeNull();
  });

  it.each([null, undefined, "INBOX", 5, []])("đầu vào lạ %j → null", (value) => {
    expect(unreadFromLabel(value)).toBeNull();
  });
});

describe("unreadLabel", () => {
  it("số thường giữ nguyên, vượt trần thì N+", () => {
    expect(unreadLabel(0)).toBe("0");
    expect(unreadLabel(GMAIL_UNREAD_DISPLAY_CAP)).toBe(String(GMAIL_UNREAD_DISPLAY_CAP));
    expect(unreadLabel(GMAIL_UNREAD_DISPLAY_CAP + 1)).toBe(`${GMAIL_UNREAD_DISPLAY_CAP}+`);
    expect(unreadLabel(50_000)).toBe(`${GMAIL_UNREAD_DISPLAY_CAP}+`);
  });
});
