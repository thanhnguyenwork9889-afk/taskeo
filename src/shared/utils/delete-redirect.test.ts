import { describe, expect, it } from "vitest";
import { IDLE, redirectHref, settleOnExists, nextOnDeletingChange, type DeleteRedirectPhase } from "./delete-redirect";

const deleting: DeleteRedirectPhase = { kind: "deleting", href: "/spaces" };
const failed: DeleteRedirectPhase = { kind: "failed", href: "/spaces" };

describe("nextOnDeletingChange", () => {
  it("idle + true → deleting, chụp target", () => {
    expect(nextOnDeletingChange(IDLE, true, "/spaces/s1")).toEqual({ kind: "deleting", href: "/spaces/s1" });
  });

  it("deleting + false → failed, giữ href", () => {
    expect(nextOnDeletingChange(deleting, false, null)).toEqual(failed);
  });

  it("idle + false → vẫn idle", () => {
    expect(nextOnDeletingChange(IDLE, false, "/spaces")).toBe(IDLE);
  });

  it("true mà không có target (thực thể đã mất) → giữ nguyên pha", () => {
    expect(nextOnDeletingChange(IDLE, true, null)).toBe(IDLE);
    expect(nextOnDeletingChange(deleting, true, null)).toBe(deleting);
  });

  it("failed + true (xoá lại) → deleting với target mới", () => {
    expect(nextOnDeletingChange(failed, true, "/spaces/s2")).toEqual({ kind: "deleting", href: "/spaces/s2" });
  });

  it("không mutate pha cũ", () => {
    const before = { ...deleting };
    nextOnDeletingChange(deleting, false, null);
    expect(deleting).toEqual(before);
  });
});

describe("settleOnExists", () => {
  it("failed + còn thực thể → idle", () => {
    expect(settleOnExists(failed, true)).toBe(IDLE);
  });

  it("failed + đã mất → giữ failed", () => {
    expect(settleOnExists(failed, false)).toBe(failed);
  });

  it("deleting + còn thực thể → giữ deleting (DELETE chưa trả)", () => {
    expect(settleOnExists(deleting, true)).toBe(deleting);
  });

  it("idle → idle", () => {
    expect(settleOnExists(IDLE, true)).toBe(IDLE);
    expect(settleOnExists(IDLE, false)).toBe(IDLE);
  });
});

describe("redirectHref", () => {
  it("đã mất + deleting hoặc failed → href", () => {
    expect(redirectHref(deleting, false)).toBe("/spaces");
    expect(redirectHref(failed, false)).toBe("/spaces");
  });

  it("đã mất + idle → null (để notFound)", () => {
    expect(redirectHref(IDLE, false)).toBeNull();
  });

  it("còn thực thể → null", () => {
    expect(redirectHref(deleting, true)).toBeNull();
    expect(redirectHref(failed, true)).toBeNull();
  });
});
