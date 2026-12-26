import { describe, expect, it, vi } from "vitest";
import { createTextDraftStore, clearTaskDrafts, guardUnsavedDrafts, hasUnsavedTaskText, pruneTaskDrafts, taskDraftKey, taskTextDrafts } from "../../../services/text/text-drafts";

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
    taskTextDrafts.begin(taskDraftKey("title", "t1"), "a")("failed");
    taskTextDrafts.begin(taskDraftKey("description", "t2"), "b")("failed");
    pruneTaskDrafts(["t2", "t3"]);
    expect(taskTextDrafts.get(taskDraftKey("title", "t1"))).toBeUndefined();
    expect(taskTextDrafts.get(taskDraftKey("description", "t2"))?.text).toBe("b");
    expect(hasUnsavedTaskText()).toBe(true);
    clearTaskDrafts();
    expect(hasUnsavedTaskText()).toBe(false);

    const finish = taskTextDrafts.begin(taskDraftKey("title", "t1"), "đang gửi");
    expect(hasUnsavedTaskText()).toBe(true);
    finish("done");
    expect(hasUnsavedTaskText()).toBe(false);
  });

  it("mỗi khoá một bản nháp", () => {
    const store = createTextDraftStore();
    store.begin("a", "chữ")("failed");
    expect(store.get("b")).toBeUndefined();
  });
});
