import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_TRUNCATED_NOTE } from "@/shared/constants/labels";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { CalendarView } from "./calendar-view";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";

vi.mock("next/navigation", () => nextNavigationMock());

// Nối dây dòng ghi chú "Lịch quá dày" của trang Lịch (T038 · P4): cờ `truncated` của
// `GET /api/calendar/events` đi qua query → `useCalendarEvents` → `CalendarBody`. Phần chọn khi
// nào hiện (theo trạng thái lưới) đã tách thành `calendarTruncated` và test ở
// `calendar-events-state.test.ts`; ở đây chỉ kiểm dây có nối thật.
//
// `RENDER_NOW` = 2026-12-01, URL giả không có `?view=` / `?date=` → tuần 30/11 – 06/12.

const EVENT = {
  id: "e1",
  start: "09:00",
  end: "10:00",
  title: "Họp đầu tuần",
  subtitle: "",
  color: "#7960CE",
  date: "2026-12-01",
  endDate: "2026-12-01",
};

function stubEvents(data: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("/api/calendar/events?")) {
      return new Response(JSON.stringify({ data, error: null }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error(`Không có route giả cho ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const CONNECTED = { isDemo: false, calendarConnected: true } as const;

describe("CalendarView · ghi chú lịch bị cắt (T038)", () => {
  it("truncated: true → hiện dòng ghi chú dưới lưới", async () => {
    stubEvents({ events: [EVENT], truncated: true });
    await renderSuspendedInShell(<CalendarView />, CONNECTED);
    expect(await screen.findByText("Họp đầu tuần")).toBeInTheDocument();
    const note = await screen.findByText(CALENDAR_TRUNCATED_NOTE);
    expect(note).toHaveTextContent("2000");
    expect(note).not.toHaveAttribute("role", "status");
  });

  it("truncated: false → không hiện ghi chú", async () => {
    stubEvents({ events: [EVENT], truncated: false });
    await renderSuspendedInShell(<CalendarView />, CONNECTED);
    expect(await screen.findByText("Họp đầu tuần")).toBeInTheDocument();
    expect(screen.queryByText(CALENDAR_TRUNCATED_NOTE)).not.toBeInTheDocument();
  });

  it("server cũ không gửi truncated → không hiện ghi chú", async () => {
    stubEvents({ events: [EVENT] });
    await renderSuspendedInShell(<CalendarView />, CONNECTED);
    expect(await screen.findByText("Họp đầu tuần")).toBeInTheDocument();
    expect(screen.queryByText(CALENDAR_TRUNCATED_NOTE)).not.toBeInTheDocument();
  });

  it("demo → không gọi API, không hiện ghi chú", async () => {
    const fetchMock = stubEvents({ events: [EVENT], truncated: true });
    await renderSuspendedInShell(<CalendarView />, { isDemo: true });
    expect(await screen.findByText("Dữ liệu mẫu · Chưa kết nối Google Calendar")).toBeInTheDocument();
    expect(screen.queryByText(CALENDAR_TRUNCATED_NOTE)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("CalendarView · đọc lịch quá hạn (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("request treo → khối lỗi có \"Thử lại\", fetch gọi đúng 1 lần", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(() => vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/calendar/events"]));
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeEnabled();
    // Quá `retryDelay` mặc định (1 s): predicate cho thử lại thì đã có request thứ hai.
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
