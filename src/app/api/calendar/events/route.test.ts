import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DEFAULT_TIME_ZONE, rangeInTimeZone } from "@/shared/utils/time-zone";
import type { CalendarRangeEvent } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  getCalendarEventsInRange: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverCalendarEventsModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { getCalendarEventsInRange: mocks.getCalendarEventsInRange };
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

const EVENTS: CalendarRangeEvent[] = [
  {
    id: "ev_all_day",
    start: "Cả ngày",
    end: "",
    title: "Nghỉ lễ",
    subtitle: "",
    color: "#7960CE",
    allDay: true,
    date: "2026-11-02",
    endDate: "2026-11-04",
  },
  {
    id: "ev_1",
    start: "09:00",
    end: "09:30",
    title: "Họp nhóm",
    subtitle: "Phòng A",
    color: "#039BE5",
    date: "2026-11-10",
    endDate: "2026-11-10",
  },
];

/** Lưới tháng 11/2026: 42 ngày từ thứ Hai 26/10 đến Chủ nhật 06/12 — đúng trần `CALENDAR_RANGE_MAX_DAYS`. */
const MONTH_FROM = "2026-10-26";
const MONTH_TO = "2026-12-06";

/** Tuần 04/03 → 10/03/2024 ở New York **vắt qua mốc giờ mùa hè** (10/03): hai đầu lệch offset khác nhau. */
const DST_WEEK_FROM = "2024-03-04";
const DST_WEEK_TO = "2024-03-10";
const DST_WEEK_ZONE = "America/New_York";

/**
 * Mốc "bây giờ" cố định cho cả file. Route **không** đọc đồng hồ (cửa sổ đến từ `?from=` / `?to=`),
 * nhưng đóng băng `Date` để test không bao giờ phụ thuộc lúc chạy — xem ca "không phụ thuộc đồng hồ".
 * Chỉ giả `Date`: `setTimeout` giả có thể làm treo phần đọc body của `Response`.
 */
const FIXED_NOW = new Date("2026-06-15T12:00:00.000Z");

const VALIDATION_MESSAGE = "Dữ liệu gửi lên không hợp lệ";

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
  return new Request(`https://taskeo.test/api/calendar/events${query}`);
}

/** `?from=&to=&tz=` cho một cửa sổ; `tz` rỗng thì không gửi. */
function rangeQuery(from: string, to: string, tz = ""): string {
  const search = new URLSearchParams({ from, to });
  if (tz) search.set("tz", tz);
  return `?${search.toString()}`;
}

/** Đối số cửa sổ mà route phải truyền xuống hàm server. */
function expectedWindow(from: string, to: string, timeZone: string): { timeZone: string; timeMin: string; timeMax: string } {
  return { timeZone, ...rangeInTimeZone(from, to, timeZone) };
}

/** 400 xong thì không được nạp module Google: kiểm bằng route vừa nạp lại. */
async function expectQueryRejected(query: string, message: string): Promise<void> {
  const { GET: freshGet } = await freshRoute();
  const response = await freshGet(request(query));
  expect(response.status).toBe(400);
  const json = await response.json();
  expect(json.data).toBeNull();
  expect(json.error.message).toBe(message);
  expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
  expect(mocks.getCalendarEventsInRange).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXED_NOW);
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.getCalendarEventsInRange.mockResolvedValue({ status: "ok", events: EVENTS, truncated: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/calendar/events — phiên", () => {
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
    await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["connection", "session"]);
  });

  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Bạn cần đăng nhập để tiếp tục" },
    });
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.getCalendarEventsInRange).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo và không import @/modules/calendar/services/server/calendar-events", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request(rangeQuery(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE)));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Máy chủ chưa được cấu hình đăng nhập và cơ sở dữ liệu" },
    });
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.getCalendarEventsInRange).not.toHaveBeenCalled();
  });

  it("trả 401 trước khi kiểm query: query rác của người chưa đăng nhập vẫn là 401", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const response = await GET(request("?from=2026-13-40"));
    expect(response.status).toBe(401);
  });
});

describe("GET /api/calendar/events — kết quả", () => {
  it("trả 200 { data: { events, truncated }, error: null } và gọi hàm server với userId + cửa sổ 42 ngày", async () => {
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { events: EVENTS, truncated: false }, error: null });
    // Ghim thẳng cửa sổ: Asia/Ho_Chi_Minh là +07 cố định, 00:00 26/10 → 00:00 07/12.
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith("user_1", {
      timeZone: DEFAULT_TIME_ZONE,
      timeMin: "2026-10-25T17:00:00Z",
      timeMax: "2026-12-06T17:00:00Z",
    });
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("cửa sổ tuần ở múi giờ khác vắt qua mốc giờ mùa hè: hai đầu lệch offset khác nhau", async () => {
    const response = await GET(request(rangeQuery(DST_WEEK_FROM, DST_WEEK_TO, DST_WEEK_ZONE)));
    expect(response.status).toBe(200);
    // 00:00 04/03 còn là EST (-05) → 05:00Z; 00:00 11/03 đã là EDT (-04) → 04:00Z.
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith("user_1", {
      timeZone: DST_WEEK_ZONE,
      timeMin: "2024-03-04T05:00:00Z",
      timeMax: "2024-03-11T04:00:00Z",
    });
  });

  it("không phụ thuộc đồng hồ: cùng query ở hai mốc 'bây giờ' cho cùng cửa sổ", async () => {
    await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE)));
    const first = mocks.getCalendarEventsInRange.mock.calls[0];
    vi.setSystemTime(new Date("2027-01-01T23:30:00.000Z"));
    await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE)));
    expect(mocks.getCalendarEventsInRange.mock.calls[1]).toEqual(first);
  });

  it("từ bằng đến → cửa sổ một ngày, vẫn 200", async () => {
    const response = await GET(request(rangeQuery("2026-11-10", "2026-11-10", DEFAULT_TIME_ZONE)));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith("user_1", {
      timeZone: DEFAULT_TIME_ZONE,
      timeMin: "2026-11-09T17:00:00Z",
      timeMax: "2026-11-10T17:00:00Z",
    });
  });

  it("trả 200 với danh sách rỗng khi cửa sổ không có sự kiện", async () => {
    mocks.getCalendarEventsInRange.mockResolvedValue({ status: "ok", events: [], truncated: false });
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { events: [], truncated: false }, error: null });
  });

  it("server báo truncated: true (cửa sổ vượt trần RANGE_EVENTS_LIMIT) → data.truncated = true", async () => {
    mocks.getCalendarEventsInRange.mockResolvedValue({ status: "ok", events: EVENTS, truncated: true });
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ data: { events: EVENTS, truncated: true }, error: null });
    expect(json.data.truncated).toBe(true);
  });

  it("server báo truncated: false → data.truncated = false (có mặt, không bị bỏ khỏi JSON)", async () => {
    mocks.getCalendarEventsInRange.mockResolvedValue({ status: "ok", events: EVENTS, truncated: false });
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data).toHaveProperty("truncated", false);
  });

  it("trả 403 có code calendar_not_connected khi chưa cấp quyền Calendar", async () => {
    mocks.getCalendarEventsInRange.mockResolvedValue({ status: "not_connected" });
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Bạn chưa kết nối Google Calendar", code: CALENDAR_NOT_CONNECTED_CODE },
    });
  });

  it("trả 502 khi Google lỗi / quá hạn", async () => {
    mocks.getCalendarEventsInRange.mockResolvedValue({ status: "error" });
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Không lấy được lịch từ Google Calendar, vui lòng thử lại sau" },
    });
  });

  it("trả 500 thông báo chung khi hàm server ném, không lộ message", async () => {
    mocks.getCalendarEventsInRange.mockRejectedValue(new Error("secret token ya29.xxx"));
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.message).toBe("Đã có lỗi xảy ra, vui lòng thử lại sau");
    expect(JSON.stringify(json)).not.toContain("ya29");
    expect(console.error).toHaveBeenCalledWith("GET /api/calendar/events", expect.anything());
  });

  it("trả 500 khi getApiUserId ném", async () => {
    mocks.getApiUserId.mockRejectedValue(new Error("db down"));
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(500);
    expect(mocks.getCalendarEventsInRange).not.toHaveBeenCalled();
  });
});

describe("GET /api/calendar/events — query 400", () => {
  it("thiếu from → 400, không nạp module Google", async () => {
    await expectQueryRejected("?to=2026-12-06", VALIDATION_MESSAGE);
  });

  it("thiếu to → 400", async () => {
    await expectQueryRejected("?from=2026-10-26", VALIDATION_MESSAGE);
  });

  it("thiếu cả hai (không query) → 400", async () => {
    await expectQueryRejected("", VALIDATION_MESSAGE);
  });

  it("from rác (2026-13-40) → 400", async () => {
    await expectQueryRejected(rangeQuery("2026-13-40", "2026-12-06"), VALIDATION_MESSAGE);
  });

  it("to trước from → 400 kèm lỗi ở trường to", async () => {
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request(rangeQuery("2026-11-10", "2026-11-09")));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error.message).toBe(VALIDATION_MESSAGE);
    expect(json.error.details.fieldErrors.to).toContain("Ngày kết thúc không được trước ngày bắt đầu");
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
  });

  it("43 ngày → 400 vì quá trần 42 ngày", async () => {
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(request(rangeQuery(MONTH_FROM, "2026-12-07")));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error.details.fieldErrors.to).toContain("Khoảng ngày tối đa 42 ngày");
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
  });

  it("from gửi lặp → 400 nói rõ tham số, không đoán giá trị", async () => {
    await expectQueryRejected(
      "?from=2026-10-26&from=2026-11-01&to=2026-12-06",
      'Tham số "from" chỉ được gửi một lần',
    );
  });

  it("to gửi lặp → 400", async () => {
    await expectQueryRejected(
      "?from=2026-10-26&to=2026-12-06&to=2026-12-07",
      'Tham số "to" chỉ được gửi một lần',
    );
  });
});

describe("GET /api/calendar/events — tham số tz", () => {
  it("thiếu tz → 200 với múi giờ mặc định", async () => {
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO)));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("tz rỗng → 200 với múi giờ mặc định", async () => {
    const response = await GET(request(`?from=${MONTH_FROM}&to=${MONTH_TO}&tz=`));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("tz rác → 200 với múi giờ mặc định, không trả 400", async () => {
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, "Mars/Olympus")));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("tz dài hơn trần 64 ký tự → 200 với múi giờ mặc định (không 400)", async () => {
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, "A".repeat(100))));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("tz gửi lặp → 200 với múi giờ mặc định (không lấy giá trị đầu, không 400)", async () => {
    const response = await GET(request(`?from=${MONTH_FROM}&to=${MONTH_TO}&tz=${DST_WEEK_ZONE}&tz=UTC`));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, DEFAULT_TIME_ZONE),
    );
  });

  it("nhận tên có dấu + đã encode (Etc/GMT+7)", async () => {
    const response = await GET(request(rangeQuery(MONTH_FROM, MONTH_TO, "Etc/GMT+7")));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, "Etc/GMT+7"),
    );
  });

  it("key lạ bị bỏ qua, vẫn 200 với múi giờ trong tz", async () => {
    const response = await GET(request(`?view=month&from=${MONTH_FROM}&to=${MONTH_TO}&tz=UTC`));
    expect(response.status).toBe(200);
    expect(mocks.getCalendarEventsInRange).toHaveBeenCalledWith(
      "user_1",
      expectedWindow(MONTH_FROM, MONTH_TO, "UTC"),
    );
  });

  it("key lạ gửi lặp không làm 400 (chỉ from / to bị chặn)", async () => {
    const response = await GET(request(`?view=week&view=month&from=${MONTH_FROM}&to=${MONTH_TO}`));
    expect(response.status).toBe(200);
  });
});

describe("GET /api/calendar/events — hạn Google", () => {
  function useProbe(probe: ReturnType<typeof googleProbe>): void {
    mocks.getCalendarEventsInRange.mockImplementation(async () => ((await probe.run()) ? { status: "ok", events: EVENTS, truncated: false } : { status: "error" }));
  }

  it("hạn tổng 10 s cho mọi bước Google: treo thì 502, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [takes(3_000), hangs, answers]);
    useProbe(probe);
    await expectRouteDeadline(probe, 10_000, () => GET(request(rangeQuery(MONTH_FROM, MONTH_TO))));
  });

  it("client bỏ request: signal của lời gọi Google bị abort, bước sau không chạy", async () => {
    const probe = googleProbe(runWithDeadline, [hangs, answers]);
    useProbe(probe);
    await expectRouteAbort(probe, (signal) => GET(new Request(request(rangeQuery(MONTH_FROM, MONTH_TO)), { signal })));
  });
});
