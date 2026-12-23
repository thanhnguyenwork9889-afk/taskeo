import { describe, expect, it, vi } from "vitest";
import { createTextDraftStore } from "./text-drafts";

describe("createTextDraftStore (TC43)", () => {
  it("đang lưu → lỗi thì giữ chữ, xong thì bỏ; mỗi lần đổi báo người nghe", () => {
    const store = createTextDraftStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const first = store.begin("a", "chữ");
    expect(store.get("a")).toEqual({ text: "chữ", status: "saving" });
    first("failed");
    expect(store.get("a")).toEqual({ text: "chữ", status: "failed" });
    store.begin("a", "chữ")("done");
    expect(store.get("a")).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    store.begin("a", "khác");
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it.each(["done", "failed"] as const)("lần lưu cũ về muộn (%s) không đụng bản nháp mới hơn", (outcome) => {
    const store = createTextDraftStore();
    const older = store.begin("a", "cũ");
    store.begin("a", "mới");
    older(outcome);
    expect(store.get("a")).toEqual({ text: "mới", status: "saving" });
  });

  it("mỗi khoá một bản nháp", () => {
    const store = createTextDraftStore();
    store.begin("a", "chữ")("failed");
    expect(store.get("b")).toBeUndefined();
  });
});
