import { describe, expect, it, vi } from "vitest";
import { clearTextDrafts, createTextDraftStore, draftKey, guardUnsavedDrafts, hasUnsavedText, pruneDrafts, textDrafts, forgetImageUpload, trackImageUpload } from "../text-drafts";

describe("createTextDraftStore", () => {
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

  it("bỏ bản nháp: ô trống, kết quả về muộn không dựng lại nó", () => {
    const store = createTextDraftStore();
    const finish = store.begin("a", "chữ");
    store.discard("a");
    finish("failed");
    expect(store.get("a")).toBeUndefined();
  });

  it("rời trang chỉ bị hỏi khi còn bản nháp lưu hỏng", () => {
    const store = createTextDraftStore();
    const target = new EventTarget();
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const remove = guardUnsavedDrafts(store, target as Window);

    const finish = store.begin("a", "chữ");
    expect(leave()).toBe(false);
    finish("failed");
    expect(leave()).toBe(true);
    store.discard("a");
    expect(leave()).toBe(false);

    store.begin("a", "chữ")("failed");
    remove();
    expect(leave()).toBe(false);
  });

  it("bỏ bản nháp của công việc không còn trong danh sách, giữ của việc khác", () => {
    textDrafts.begin(draftKey("task", "t1", "title"), "a")("failed");
    textDrafts.begin(draftKey("task", "t2", "description"), "b")("failed");
    pruneDrafts("task", ["t2", "t3"]);
    expect(textDrafts.get(draftKey("task", "t1", "title"))).toBeUndefined();
    expect(textDrafts.get(draftKey("task", "t2", "description"))?.text).toBe("b");
    expect(hasUnsavedText()).toBe(true);
    clearTextDrafts();
    expect(hasUnsavedText()).toBe(false);

    const finish = textDrafts.begin(draftKey("task", "t1", "title"), "đang gửi");
    expect(hasUnsavedText()).toBe(true);
    finish("done");
    expect(hasUnsavedText()).toBe(false);
  });

  it("dọn bản nháp công việc không đụng bản nháp dự án", () => {
    textDrafts.begin(draftKey("project", "p1", "description"), "a")("failed");
    pruneDrafts("task", []);
    expect(hasUnsavedText()).toBe(true);
    pruneDrafts("project", ["p2"]);
    expect(hasUnsavedText()).toBe(false);
  });

  it("hình đang tải lên hoặc tải hỏng tính là chưa lưu và chặn rời trang cho tới khi xong hoặc bị bỏ", () => {
    const leave = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    vi.stubGlobal("window", new EventTarget());
    const remove = guardUnsavedDrafts(textDrafts, window);
    const finish = trackImageUpload(draftKey("task", "t1", "description"), "u1");
    pruneDrafts("task", ["t1"]);
    expect(hasUnsavedText()).toBe(true);
    expect(leave()).toBe(true);
    finish("done");
    expect(hasUnsavedText()).toBe(false);
    expect(leave()).toBe(false);

    trackImageUpload(draftKey("task", "t1", "description"), "u2")("failed");
    expect(leave()).toBe(true);
    forgetImageUpload(draftKey("task", "t1", "description"), "u2");
    expect(leave()).toBe(false);

    trackImageUpload(draftKey("task", "t1", "description"), "u3")("failed");
    pruneDrafts("task", []);
    expect(hasUnsavedText()).toBe(false);
    remove();
    vi.unstubAllGlobals();
  });

  it("mỗi khoá một bản nháp", () => {
    const store = createTextDraftStore();
    store.begin("a", "chữ")("failed");
    expect(store.get("b")).toBeUndefined();
  });
});
