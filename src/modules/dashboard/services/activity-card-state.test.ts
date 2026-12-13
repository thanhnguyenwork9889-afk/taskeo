import { describe, expect, it } from "vitest";
import { addDays, toISODate } from "@/shared/utils/dates";
import { completionWindowStart } from "@/modules/dashboard/services/stats";
import type { Activity } from "@/shared/types/types";
import { ActivityCardRequestError } from "./activity-card-api";
import {
  activityCardErrorInfo,
  activityCardViewState,
  activityWindowComplete,
  activityWindowFrom,
  pickActivityCardError,
  type ActivityCardStateInput,
  type ActivityQueryState,
} from "./activity-card-state";

const SUCCESS: ActivityQueryState = { status: "success", error: null, hasData: true };
const PENDING: ActivityQueryState = { status: "pending", error: null, hasData: false };

function errored(error: unknown, hasData = false): ActivityQueryState {
  return { status: "error", error, hasData };
}

const BASE: ActivityCardStateInput = { isDemo: false, tasks: SUCCESS, activities: SUCCESS };

describe("activityCardViewState", () => {
  it.each<[string, Partial<ActivityCardStateInput>, ReturnType<typeof activityCardViewState>]>([
    ["demo thắng mọi tổ hợp, kể cả khi có lỗi", { isDemo: true, tasks: errored(new TypeError("x")) }, "demo"],
    ["demo khi đang tải", { isDemo: true, tasks: PENDING, activities: PENDING }, "demo"],
    ["demo khi cả hai cùng lỗi", { isDemo: true, tasks: errored(new Error("a")), activities: errored(new Error("b")) }, "demo"],
    ["tasks lỗi, chưa có dữ liệu", { tasks: errored(new ActivityCardRequestError("x", 502)) }, "error"],
    ["activities lỗi, chưa có dữ liệu", { activities: errored(new TypeError("Failed to fetch")) }, "error"],
    ["cả hai cùng lỗi", { tasks: errored(new Error("a")), activities: errored(new Error("b")) }, "error"],
    [
      "đã có đủ dữ liệu, refetch nền của tasks lỗi → giữ số cũ",
      { tasks: errored(new ActivityCardRequestError("x", 502), true) },
      "ready",
    ],
    [
      "đã có đủ dữ liệu, refetch nền của activities lỗi → giữ số cũ",
      { activities: errored(new TypeError("Failed to fetch"), true) },
      "ready",
    ],
    [
      "tasks lỗi và chưa có dữ liệu dù activities đã có (hasData là AND)",
      { tasks: errored(new Error("a"), false), activities: SUCCESS },
      "error",
    ],
    [
      "activities lỗi và chưa có dữ liệu dù tasks đã có (hasData là AND)",
      { tasks: SUCCESS, activities: errored(new Error("b"), false) },
      "error",
    ],
    ["tasks đang tải", { tasks: PENDING }, "loading"],
    ["activities đang tải", { activities: PENDING }, "loading"],
    ["cả hai đang tải", { tasks: PENDING, activities: PENDING }, "loading"],
    [
      "lỗi nhưng còn dữ liệu, query kia đang tải → vẫn đang tải",
      { tasks: errored(new Error("a"), true), activities: { ...PENDING, hasData: true } },
      "loading",
    ],
    ["cả hai xong", {}, "ready"],
  ])("%s", (_label, override, expected) => {
    expect(activityCardViewState({ ...BASE, ...override })).toBe(expected);
  });
});

describe("pickActivityCardError", () => {
  it("ưu tiên lỗi 401 dù nó nằm ở activities", () => {
    const expired = new ActivityCardRequestError("Chưa đăng nhập", 401);
    expect(pickActivityCardError(new TypeError("Failed to fetch"), expired)).toBe(expired);
  });

  it("ưu tiên lỗi 401 khi nó nằm ở tasks", () => {
    const expired = new ActivityCardRequestError("Chưa đăng nhập", 401);
    expect(pickActivityCardError(expired, new ActivityCardRequestError("x", 500))).toBe(expired);
  });

  it("không có 401 → lấy lỗi của tasks trước", () => {
    const tasksError = new ActivityCardRequestError("Tasks hỏng", 500);
    expect(pickActivityCardError(tasksError, new TypeError("Failed to fetch"))).toBe(tasksError);
  });

  it("chỉ activities lỗi → lấy lỗi của activities", () => {
    const activitiesError = new TypeError("Failed to fetch");
    expect(pickActivityCardError(undefined, activitiesError)).toBe(activitiesError);
  });

  it("cả hai không lỗi → undefined", () => {
    expect(pickActivityCardError(undefined, null)).toBeUndefined();
    expect(pickActivityCardError(null, null)).toBeUndefined();
  });
});

describe("activityCardErrorInfo", () => {
  it.each([200, 204, 304])(
    "phản hồi %i sai hình dạng → câu riêng về định dạng, vẫn cho thử lại",
    (status) => {
      const info = activityCardErrorInfo(new ActivityCardRequestError("Phản hồi không hợp lệ", status));
      expect(info.canRetry).toBe(true);
      expect(info.message).toBe("Dữ liệu trả về không đúng định dạng. Hãy thử lại hoặc tải lại trang.");
      expect(info.message).not.toMatch(/máy chủ đang bận/);
    },
  );

  it("401 → báo hết phiên, không cho thử lại", () => {
    const info = activityCardErrorInfo(new ActivityCardRequestError("Chưa đăng nhập", 401));
    expect(info.canRetry).toBe(false);
    expect(info.message).toBe("Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.");
  });

  it.each([400, 403, 404])("4xx khác (%i) → hiện thông điệp của API, không cho thử lại", (status) => {
    const info = activityCardErrorInfo(new ActivityCardRequestError("Tham số không hợp lệ", status));
    expect(info).toMatchObject({ canRetry: false, message: "Tham số không hợp lệ" });
  });

  it("4xx với thông điệp toàn khoảng trắng → câu mặc định, không hứa thử lại", () => {
    const info = activityCardErrorInfo(new ActivityCardRequestError("   ", 400));
    expect(info.canRetry).toBe(false);
    expect(info.message).toBe("Yêu cầu không hợp lệ. Hãy tải lại trang.");
  });

  it.each<[string, unknown]>([
    ["500", new ActivityCardRequestError("Lỗi máy chủ", 500)],
    ["502", new ActivityCardRequestError("Bad gateway", 502)],
    ["503", new ActivityCardRequestError("Chưa cấu hình", 503)],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["undefined", undefined],
    ["null", null],
  ])("%s → câu tạm thời, cho thử lại", (_label, error) => {
    const info = activityCardErrorInfo(error);
    expect(info.canRetry).toBe(true);
    expect(info.message).toMatch(/thử lại/);
    expect(info.message).not.toMatch(/Google/);
  });
});

function activity(id: string, createdAt: string): Activity {
  return { id, type: "task_created", entityId: null, message: `Hoạt động ${id}`, createdAt };
}

/** 12:00 giờ địa phương để `toISODate` không lệch ngày vì múi giờ. */
function at(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 12).toISOString();
}

describe("activityWindowComplete", () => {
  // Server đã lọc `createdAt >= from` (đầu cửa sổ), nên mọi phần tử đều nằm trong cửa sổ: chạm trần
  // nghĩa là các ngày cũ hơn trong cửa sổ có thể đã bị cắt, bất kể bản ghi cũ nhất rơi vào ngày nào.

  it("danh sách rỗng → đủ", () => {
    expect(activityWindowComplete([], 200)).toBe(true);
  });

  it("chưa chạm trần (length < limit) → đủ", () => {
    const list = [activity("a", at("2026-11-30")), activity("b", at("2026-11-29"))];
    expect(activityWindowComplete(list, 200)).toBe(true);
    expect(activityWindowComplete(list, 3)).toBe(true);
  });

  it("length === limit → chưa đủ, kể cả khi bản ghi cũ nhất trước đầu cửa sổ cũ (logic cũ coi là đủ)", () => {
    // Ca đột biến: logic cũ so ngày cũ nhất với đầu cửa sổ và trả `true` ở đây → bỏ sót cảnh báo.
    const list = [activity("a", at("2026-11-30")), activity("b", at("2026-11-20"))];
    expect(activityWindowComplete(list, 2)).toBe(false);
  });

  it("length === limit với createdAt rác → vẫn chưa đủ (không dựa vào ngày)", () => {
    const list = [activity("a", "rác"), activity("b", "")];
    expect(activityWindowComplete(list, 2)).toBe(false);
  });

  it("vượt trần (length > limit) vẫn coi là chạm trần", () => {
    const list = [activity("a", at("2026-11-30")), activity("b", at("2026-11-29"))];
    expect(activityWindowComplete(list, 1)).toBe(false);
  });

  it.each([0, -1])("limit = %i → đủ (không suy luận được)", (limit) => {
    const list = [activity("a", at("2026-11-30"))];
    expect(activityWindowComplete(list, limit)).toBe(true);
    expect(activityWindowComplete([], limit)).toBe(true);
  });
});

describe("activityWindowFrom", () => {
  it.each(["2026-12-09", "2026-03-01", "2027-01-03"])("today = %s → 0 giờ địa phương của ngày today − 6", (today) => {
    const from = activityWindowFrom(today);
    const parsed = new Date(from);
    expect(parsed.getHours()).toBe(0);
    expect(parsed.getMinutes()).toBe(0);
    expect(parsed.getSeconds()).toBe(0);
    expect(parsed.getMilliseconds()).toBe(0);
    expect(toISODate(parsed)).toBe(addDays(today, -6));
  });

  it("trả chuỗi ISO có múi giờ (Z) để server nhận được", () => {
    expect(activityWindowFrom("2026-12-09")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it("khớp ngày đầu cửa sổ của biểu đồ (completionWindowStart)", () => {
    expect(toISODate(new Date(activityWindowFrom("2026-12-09")))).toBe(completionWindowStart("2026-12-09"));
  });
});
