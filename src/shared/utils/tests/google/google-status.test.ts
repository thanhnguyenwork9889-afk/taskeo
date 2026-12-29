import { describe, expect, it } from "vitest";
import { currentLocation, googleDisconnectCopy, googleStatus, googleSwitchRow } from "../../google/google-status";

describe("googleStatus", () => {
  it("hides the Google control in demo mode, whatever the flags say", () => {
    expect(googleStatus({ isDemo: true, driveConnected: false, calendarConnected: false })).toBe("hidden");
    expect(googleStatus({ isDemo: true, driveConnected: true, calendarConnected: false })).toBe("hidden");
    expect(googleStatus({ isDemo: true, driveConnected: false, calendarConnected: true })).toBe("hidden");
    expect(googleStatus({ isDemo: true, driveConnected: true, calendarConnected: true })).toBe("hidden");
  });

  it("offers to connect when signed in with no Google scope granted", () => {
    expect(googleStatus({ isDemo: false, driveConnected: false, calendarConnected: false })).toBe("connect");
  });

  it("shows connected when drive.file is granted", () => {
    expect(googleStatus({ isDemo: false, driveConnected: true, calendarConnected: false })).toBe("connected");
  });

  it("shows connected when only calendar.readonly is granted, so it can be revoked", () => {
    expect(googleStatus({ isDemo: false, driveConnected: false, calendarConnected: true })).toBe("connected");
  });

  it("shows connected when both scopes are granted", () => {
    expect(googleStatus({ isDemo: false, driveConnected: true, calendarConnected: true })).toBe("connected");
  });
});

describe("googleSwitchRow", () => {
  it("invites connecting Drive when nothing is granted", () => {
    expect(googleSwitchRow({ driveConnected: false, calendarConnected: false })).toEqual({
      kind: "drive",
      name: "Google Drive",
      connected: false,
      status: "Chưa kết nối",
    });
  });

  it("names Drive alone when only drive.file is granted", () => {
    expect(googleSwitchRow({ driveConnected: true, calendarConnected: false })).toEqual({
      kind: "drive",
      name: "Google Drive",
      connected: true,
      status: "Đã kết nối",
    });
  });

  it("names Calendar alone when only calendar.readonly is granted", () => {
    expect(googleSwitchRow({ driveConnected: false, calendarConnected: true })).toEqual({
      kind: "calendar",
      name: "Google Calendar",
      connected: true,
      status: "Đã kết nối",
    });
  });

  it("names both when both scopes are granted", () => {
    expect(googleSwitchRow({ driveConnected: true, calendarConnected: true })).toEqual({
      kind: "both",
      name: "Google Drive · Lịch",
      connected: true,
      status: "Đã kết nối",
    });
  });
});

describe("googleDisconnectCopy", () => {
  it("names only Drive when that is all the user granted", () => {
    expect(googleDisconnectCopy("drive")).toEqual({
      title: "Ngắt kết nối Google Drive?",
      granted: "Google Drive",
    });
  });

  it("names only Calendar when that is all the user granted", () => {
    expect(googleDisconnectCopy("calendar")).toEqual({
      title: "Ngắt kết nối Google Calendar?",
      granted: "Google Calendar",
    });
  });

  it("lists both scopes when both are granted", () => {
    expect(googleDisconnectCopy("both")).toEqual({
      title: "Ngắt kết nối Google?",
      granted: "Google Drive và Google Calendar",
    });
  });
});

describe("currentLocation", () => {
  it("returns the pathname alone when there is no query", () => {
    expect(currentLocation("/tasks", "")).toBe("/tasks");
    expect(currentLocation("/", "")).toBe("/");
  });

  it("treats a bare '?' or whitespace as no query", () => {
    expect(currentLocation("/tasks", "?")).toBe("/tasks");
    expect(currentLocation("/tasks", "   ")).toBe("/tasks");
  });

  it("appends a query given without the leading '?' (URLSearchParams.toString())", () => {
    expect(currentLocation("/tasks", "type=bug&page=2")).toBe("/tasks?type=bug&page=2");
  });

  it("accepts a query that already starts with '?' without doubling it", () => {
    expect(currentLocation("/tasks", "?type=bug")).toBe("/tasks?type=bug");
  });
});
