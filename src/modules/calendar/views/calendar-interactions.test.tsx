import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderSuspendedInShell } from "@/test/render";
import { CalendarView } from "./calendar-view";

// Tương tác của trang Lịch (T087): chip sự kiện mở Google Calendar, `+N` mở cách xem theo ngày,
// và chính cách xem theo ngày. `RENDER_NOW` = 2026-12-01 (xem `renderSuspendedInShell`).

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", async () => {
  const { nextNavigationMock } = await import("@/test/next-navigation");
  return { ...nextNavigationMock(), useSearchParams: () => new URLSearchParams(nav.search) };
});

const GOOD_LINK = "https://www.google.com/calendar/event?eid=abc123";

function event(id: string, title: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    start: "09:00",
    end: "10:00",
    title,
    subtitle: "",
    color: "#7960CE",
    date: "2026-12-01",
    endDate: "2026-12-01",
    ...overrides,
  };
}

function stubEvents(events: unknown[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).startsWith("/api/calendar/events?")) {
      return new Response(JSON.stringify({ data: { events, truncated: false }, error: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Không có route giả cho ${String(input)}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const CONNECTED = { isDemo: false, calendarConnected: true } as const;

describe("chip sự kiện mở Google Calendar", () => {
  it("có htmlLink → liên kết tab mới, rel an toàn; không có htmlLink → chữ thường, không bấm được", async () => {
    nav.search = "";
    stubEvents([event("e1", "Họp có link", { htmlLink: GOOD_LINK }), event("e2", "Họp không link")]);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);

    const link = await screen.findByRole("link", { name: /Họp có link/ });
    expect(link).toHaveAttribute("href", GOOD_LINK);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Họp không link")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Họp không link/ })).not.toBeInTheDocument();
  });

  it("htmlLink không an toàn (javascript:) làm phản hồi bị từ chối, không bao giờ thành href", async () => {
    nav.search = "";
    stubEvents([event("e1", "Họp xấu", { htmlLink: "javascript:alert(1)" })]);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
  });
});

describe("+N và cách xem theo ngày", () => {
  const MANY = ["Một", "Hai", "Ba", "Bốn", "Năm"].map((title, index) => event(`m${index}`, `Việc ${title}`, { start: `0${index + 1}:00`, end: `0${index + 1}:30` }));

  it("lưới tháng cắt ở 3 sự kiện; +N là liên kết tới cách xem theo ngày của đúng ngày đó", async () => {
    nav.search = "view=month&date=2026-12-01";
    stubEvents(MANY);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);

    const more = await screen.findByTitle(/Còn 2 sự kiện nữa trong ngày/);
    expect(more.tagName).toBe("A");
    expect(more).toHaveTextContent("+2 sự kiện nữa, xem cả ngày");
    expect(more).toHaveAttribute("href", "/calendar?view=day&date=2026-12-01");
    expect(screen.queryByText("Việc Năm")).not.toBeInTheDocument();
  });

  it("cách xem theo ngày: hỏi đúng một ngày, liệt kê đủ 5 sự kiện, không còn +N, tiêu đề và nút Ngày đang chọn", async () => {
    nav.search = "view=day&date=2026-12-01";
    const fetchMock = stubEvents(MANY);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);

    for (const title of ["Một", "Hai", "Ba", "Bốn", "Năm"]) {
      expect(await screen.findByText(new RegExp(`Việc ${title}`))).toBeInTheDocument();
    }
    expect(screen.queryByTitle(/sự kiện nữa trong ngày/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ngày 01/12/2026");

    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("from=2026-12-01");
    expect(url).toContain("to=2026-12-01");

    const views = screen.getByRole("navigation", { name: "Cách xem lịch" });
    expect(within(views).getByRole("link", { name: "Ngày" })).toHaveAttribute("aria-current", "true");
    expect(within(views).getByRole("link", { name: "Tuần" })).toHaveAttribute("href", "/calendar?date=2026-12-01");
  });

  it("cách xem theo ngày: Trước / Sau dịch đúng một ngày, ngày trống có câu riêng", async () => {
    nav.search = "view=day&date=2026-12-01";
    stubEvents([]);
    await renderSuspendedInShell(<CalendarView />, CONNECTED);

    // `findByText` ném lỗi khi câu này hiện hai lần (T130 · lỗi 4).
    expect(await screen.findByText("Không có sự kiện nào trong ngày này.")).toBeInTheDocument();
    const steps = screen.getByRole("navigation", { name: "Đổi cửa sổ lịch" });
    expect(within(steps).getByRole("link", { name: "Ngày trước" })).toHaveAttribute("href", "/calendar?view=day&date=2026-11-30");
    expect(within(steps).getByRole("link", { name: "Ngày sau" })).toHaveAttribute("href", "/calendar?view=day&date=2026-12-02");
  });
});
