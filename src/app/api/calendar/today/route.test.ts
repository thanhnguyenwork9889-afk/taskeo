import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DEFAULT_TIME_ZONE, dayRangeInTimeZone } from "@/shared/utils/time-zone";
import type { CalendarEvent } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  getTodayCalendarEvents: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverCalendarEventsModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { getTodayCalendarEvents: mocks.getTodayCalendarEvents };
});

vi.mock("@/modules/calendar/services/server/calendar-events", serverCalendarEventsModule);

import { GET } from "./route";
import {
  expectRouteAbort,
  expectRouteDeadline,
  answers,
  googleProbe,
  hangs,
  takes,
} from "@/test/read-route-google-probe";
import { runWithDeadline } from "@/core/google/deadline";

const EVENTS: CalendarEvent[] = [
  { id: "ev_all_day", start: "Cả ngày", end: "", title: "Nghỉ lễ", subtitle: "", color: "#7960CE", allDay: true },
  { id: "ev_1", start: "09:00", end: "09:30", title: "Họp nhóm", subtitle: "Phòng A", color: "#039BE5" },
];

/** Múi giờ khác `DEFAULT_TIME_ZONE` đủ nhiều để cửa sổ ngày không trùng nhau. */
const OTHER_TIME_ZONE = "America/New_York";

/**
 * Mốc "bây giờ" cố định cho cả file. Route gọi `new Date()` lúc chạy còn test tính cửa sổ mong
 * đợi lúc assert: nếu nửa đêm (theo múi giờ đang kiểm) rơi vào khoảng giữa hai lần đó thì test đỏ
 * ngẫu nhiên và không tái hiện được, nên đóng băng đồng hồ rồi so với chính mốc này.
 * 12:00 UTC ngày 15/06/2026 là giữa ngày ở mọi múi giờ dùng trong file — `DEFAULT_TIME_ZONE`
 * 19:00, `America/New_York` 08:00, `Etc/GMT+7` 05:00, `UTC` 12:00 — nên không ca nào nằm sát mốc
 * chuyển ngày, và cách xa hai mốc chuyển giờ mùa hè của New York (tháng 3 và tháng 11).
 */
const FIXED_NOW = new Date("2026-06-15T12:00:00.000Z");

/**
 * Nạp lại route với module cache sạch: factory `vi.mock("@/modules/calendar/services/server/calendar-events")` chạy
 * lại nếu route import module đó, nên `serverModuleLoaded` phản ánh đúng lần gọi này.
 */
async function freshRoute(): Promise<typeof import("./route")> {
  vi.resetModules();
  vi.doMock("@/modules/calendar/services/server/calendar-events", serverCalendarEventsModule);
  return import("./route");
}

function request(query = ""): Request {
  return new Request(`https://taskeo.test/api/calendar/today${query}`);
}

/** Đối số cửa sổ mà route phải truyền xuống hàm server cho `timeZone`. */
function expectedWindow(timeZone: string): { timeZone: string; timeMin: string; timeMax: string } {
  return { timeZone, ...dayRangeInTimeZone(FIXED_NOW, timeZone) };
}

beforeEach(() => {
  // Chỉ giả `Date`: route và `dayRangeInTimeZone` không dùng timer, mà `setTimeout` giả thì có thể
  // làm treo phần đọc body của `Response`.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXED_NOW);
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.getTodayCalendarEvents.mockResolvedValue({ status: "ok", events: EVENTS });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/calendar/today — phiên", () => {
  it("chờ connection() trước khi đọc phiên", async () => {
    const order: string[] = [];
    mocks.connection.mockImplementation(async () => {
      order.push("connection");
      return undefined;
    });
    mocks.getApiUserId.mockImplementation(async () => {
      order.push("session");
      return { ok: true, userId: "user_1" };
    });
    await GET(request());
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["connection", "session"]);
  });

  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Bạn cần đăng nhập để tiếp tục" },
    });
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.getTodayCalendarEvents).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo và không import @/modules/calendar/services/server/calendar-events", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request("?tz=Asia%2FHo_Chi_Minh"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Máy chủ chưa được cấu hình đăng nhập và cơ sở dữ liệu" },
    });
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.getTodayCalendarEvents).not.toHaveBeenCalled();
  });
});

describe("GET /api/calendar/today — kết quả", () => {
  it("trả 200 { data: { events }, error: null } và gọi hàm server với userId + cửa sổ ngày", async () => {
    const response = await GET(request(`?tz=${encodeURIComponent(DEFAULT_TIME_ZONE)}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { events: EVENTS }, error: null });
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(DEFAULT_TIME_ZONE));
  });

  it("trả 200 với danh sách rỗng khi lịch hôm nay trống", async () => {
    mocks.getTodayCalendarEvents.mockResolvedValue({ status: "ok", events: [] });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { events: [] }, error: null });
  });

  it("trả 403 có code calendar_not_connected khi chưa cấp quyền Calendar", async () => {
    mocks.getTodayCalendarEvents.mockResolvedValue({ status: "not_connected" });
    const response = await GET(request());
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json).toEqual({
      data: null,
      error: { message: "Bạn chưa kết nối Google Calendar", code: CALENDAR_NOT_CONNECTED_CODE },
    });
  });

  it("trả 502 khi Google lỗi / quá hạn", async () => {
    mocks.getTodayCalendarEvents.mockResolvedValue({ status: "error" });
    const response = await GET(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Không lấy được lịch hôm nay từ Google Calendar, vui lòng thử lại sau" },
    });
  });

  it("trả 500 thông báo chung khi hàm server ném, không lộ message", async () => {
    mocks.getTodayCalendarEvents.mockRejectedValue(new Error("secret token ya29.xxx"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.message).toBe("Đã có lỗi xảy ra, vui lòng thử lại sau");
    expect(JSON.stringify(json)).not.toContain("ya29");
    expect(console.error).toHaveBeenCalledWith("GET /api/calendar/today", expect.anything());
  });

  it("trả 500 khi getApiUserId ném", async () => {
    mocks.getApiUserId.mockRejectedValue(new Error("db down"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(mocks.getTodayCalendarEvents).not.toHaveBeenCalled();
  });
});

describe("GET /api/calendar/today — tham số tz", () => {
  it("dùng đúng múi giờ client gửi, cửa sổ khác với múi giờ mặc định", async () => {
    const response = await GET(request(`?tz=${encodeURIComponent(OTHER_TIME_ZONE)}`));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(OTHER_TIME_ZONE));
    const other = expectedWindow(OTHER_TIME_ZONE);
    const fallback = expectedWindow(DEFAULT_TIME_ZONE);
    expect(other.timeMin).not.toBe(fallback.timeMin);
    expect(other.timeMax).not.toBe(fallback.timeMax);
  });

  it("nhận tên có dấu + đã encode (Etc/GMT+7)", async () => {
    const response = await GET(request("?tz=Etc%2FGMT%2B7"));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow("Etc/GMT+7"));
  });

  it("thiếu tz → 200 với múi giờ mặc định", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(DEFAULT_TIME_ZONE));
  });

  it("tz rác → 200 với múi giờ mặc định, không trả 400", async () => {
    const response = await GET(request("?tz=Mars%2FOlympus"));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(DEFAULT_TIME_ZONE));
  });

  it("tz rỗng → 200 với múi giờ mặc định", async () => {
    const response = await GET(request("?tz="));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(DEFAULT_TIME_ZONE));
  });

  it("tz gửi lặp → 200 với múi giờ mặc định (không lấy giá trị đầu, không 400)", async () => {
    const response = await GET(request(`?tz=${encodeURIComponent(OTHER_TIME_ZONE)}&tz=UTC`));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow(DEFAULT_TIME_ZONE));
  });

  it("key lạ bị bỏ qua, vẫn 200 với múi giờ trong tz", async () => {
    const response = await GET(request("?limit=5&tz=UTC"));
    expect(response.status).toBe(200);
    expect(mocks.getTodayCalendarEvents).toHaveBeenCalledWith("user_1", expectedWindow("UTC"));
  });
});

describe("GET /api/calendar/today — hạn Google", () => {
  function useProbe(probe: ReturnType<typeof googleProbe>): void {
    mocks.getTodayCalendarEvents.mockImplementation(async () => ((await probe.run()) ? { status: "ok", events: EVENTS } : { status: "error" }));
  }

  it("hạn tổng 10 s cho mọi bước Google: treo thì 502, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [takes(3_000), hangs, answers]);
    useProbe(probe);
    await expectRouteDeadline(probe, 10_000, () => GET(request()));
  });

  it("client bỏ request: signal của lời gọi Google bị abort, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [hangs, answers]);
    useProbe(probe);
    await expectRouteAbort(probe, (signal) => GET(new Request(request(), { signal })));
  });
});
