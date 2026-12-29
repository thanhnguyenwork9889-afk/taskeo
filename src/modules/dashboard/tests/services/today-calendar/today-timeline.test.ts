import { describe, expect, it } from "vitest";
import type { CalendarDayEvent } from "@/shared/types";
import { layoutTimeline, MIN_SLOT_MINUTES, remainingEvents, scrollLeftForNow } from "../../../services/today-calendar/today-timeline";

const NOW = new Date(2026, 11, 29, 10, 20);

function event(id: string, start: string, end: string, extra: Partial<CalendarDayEvent> = {}): CalendarDayEvent {
  return { id, start, end, title: id, subtitle: "", color: "#2340E0", ...extra };
}

/** Phần trăm của một mốc phút trong cửa sổ 08:00–22:00. */
const at = (hour: number) => ((hour - 8) / 14) * 100;

describe("layoutTimeline", () => {
  it("lịch trống → cửa sổ 08:00–22:00, không khối, một làn, vạch hiện tại đúng chỗ", () => {
    const layout = layoutTimeline([], NOW);
    expect(layout.blocks).toEqual([]);
    expect(layout.allDay).toEqual([]);
    expect(layout.laneCount).toBe(1);
    expect(layout.hours[0]).toEqual({ label: "08:00", left: 0 });
    expect(layout.hours.at(-1)?.label).toBe("20:00");
    expect(layout.nowLeft).toBeCloseTo(at(10 + 20 / 60));
  });

  it("sự kiện dài hơn khe tối thiểu: khối trùng thời lượng, thanh màu phủ trọn", () => {
    const [block] = layoutTimeline([event("a", "14:00", "17:30")], NOW).blocks;
    expect(block.left).toBeCloseTo(at(14));
    expect(block.width).toBeCloseTo((3.5 / 14) * 100);
    expect(block.barOffset).toBe(0);
    expect(block.barWidth).toBe(100);
    expect(block.ended).toBe(false);
  });

  it("sự kiện ngắn: khối rộng bằng khe tối thiểu để còn chỗ cho tên, thanh màu đúng thời lượng", () => {
    const [block] = layoutTimeline([event("a", "09:00", "09:15")], NOW).blocks;
    expect(block.width).toBeCloseTo((MIN_SLOT_MINUTES / (14 * 60)) * 100);
    expect(block.barWidth).toBeCloseTo((15 / MIN_SLOT_MINUTES) * 100);
    expect(block.ended).toBe(true);
  });

  it("sự kiện chồng nhau xuống làn khác; làn trống được dùng lại", () => {
    const layout = layoutTimeline([event("a", "09:00", "12:00"), event("b", "10:00", "11:00"), event("c", "13:00", "14:00")], NOW);
    expect(layout.blocks.map((b) => [b.event.id, b.lane])).toEqual([["a", 0], ["b", 1], ["c", 0]]);
    expect(layout.laneCount).toBe(2);
  });

  it("ngoài giờ mặc định: cửa sổ nới ra để không sự kiện nào bị mất", () => {
    const layout = layoutTimeline([event("sớm", "05:30", "06:00"), event("muộn", "23:30", "23:45")], NOW);
    expect(layout.hours[0].label).toBe("05:00");
    for (const block of layout.blocks) {
      expect(block.left).toBeGreaterThanOrEqual(0);
      expect(block.left + block.width).toBeLessThanOrEqual(100.0001);
    }
    // Sát mép phải: khối lùi sang trái, thanh màu vẫn ở đúng giờ.
    const late = layout.blocks[1];
    expect(late.barOffset).toBeGreaterThan(0);
    expect(late.left + (late.barOffset / 100) * late.width).toBeCloseTo(((23.5 - 5) / (24 - 5)) * 100);
  });

  it("sự kiện cả ngày nằm riêng, không chiếm làn", () => {
    const layout = layoutTimeline([event("lễ", "Cả ngày", "", { allDay: true })], NOW);
    expect(layout.allDay.map((e) => e.id)).toEqual(["lễ"]);
    expect(layout.blocks).toEqual([]);
  });

  it("ngày cuối sự kiện nhiều ngày ('đến HH:mm') bắt đầu từ mép trái; ngày đầu (end rỗng) chạy tới hết", () => {
    const layout = layoutTimeline([event("cuối", "20:00", "11:00", { endsToday: true }), event("đầu", "15:00", "")], NOW);
    const [last, first] = layout.blocks;
    expect(last.left).toBe(0);
    expect((last.barWidth / 100) * last.width).toBeCloseTo(at(11));
    expect(first.left + first.width).toBeCloseTo(100);
  });

  it("kết thúc đúng 00:00 → tính là hết ngày", () => {
    const [block] = layoutTimeline([event("a", "21:00", "00:00")], NOW).blocks;
    expect(block.left + block.width).toBeCloseTo(100);
    expect(block.ended).toBe(false);
  });

  it("sự kiện dài 0 phút (kết thúc = bắt đầu) không kéo tới nửa đêm", () => {
    const [block] = layoutTimeline([event("a", "14:00", "14:00")], NOW).blocks;
    expect(block.barWidth).toBe(0);
    expect(block.width).toBeCloseTo((MIN_SLOT_MINUTES / (14 * 60)) * 100);
    expect(remainingEvents([event("a", "09:00", "09:00")], NOW)).toEqual([]);
  });

  it("giờ hiện tại ngoài cửa sổ → không có vạch", () => {
    expect(layoutTimeline([], new Date(2026, 11, 29, 6, 0)).nowLeft).toBeNull();
    expect(layoutTimeline([], new Date(2026, 11, 29, 23, 0)).nowLeft).toBeNull();
  });

  it("không đổi mảng đầu vào", () => {
    const events = [event("b", "14:00", "15:00"), event("a", "09:00", "10:00")];
    const copy = structuredClone(events);
    layoutTimeline(events, NOW);
    expect(events).toEqual(copy);
  });
});

describe("remainingEvents", () => {
  it("bỏ sự kiện đã xong; giữ đang diễn ra, sắp tới, cả ngày và chưa có giờ kết thúc", () => {
    const events = [
      event("xong", "09:00", "10:00"),
      event("đang", "10:00", "11:00"),
      event("tới", "14:00", "15:00"),
      event("lễ", "Cả ngày", "", { allDay: true }),
      event("mở", "08:00", ""),
    ];
    expect(remainingEvents(events, NOW).map((e) => e.id)).toEqual(["đang", "tới", "lễ", "mở"]);
  });
});

describe("scrollLeftForNow", () => {
  it("đặt vạch bây giờ vào giữa khung nhìn", () => {
    expect(scrollLeftForNow(50, 1000, 400)).toBe(300);
  });

  it("không cuộn quá hai đầu; không có vạch hoặc khung đủ rộng thì ở mép trái", () => {
    expect(scrollLeftForNow(5, 1000, 400)).toBe(0);
    expect(scrollLeftForNow(99, 1000, 400)).toBe(600);
    expect(scrollLeftForNow(null, 1000, 400)).toBe(0);
    expect(scrollLeftForNow(50, 400, 400)).toBe(0);
  });
});
