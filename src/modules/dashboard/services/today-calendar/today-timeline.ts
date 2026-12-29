import type { CalendarDayEvent } from "@/shared/types";

// Phần thuần của dòng thời gian "Lịch hôm nay": vị trí, độ rộng và làn của từng sự kiện.

/** Khung giờ mặc định; sự kiện nằm ngoài thì khung nới ra. */
const DAY_START_HOUR = 8;
const DAY_END_HOUR = 22;
const HOUR_LABEL_STEP = 2;
const MINUTES_PER_DAY = 24 * 60;

/** Bề rộng tối thiểu của một khối (tính bằng phút) để còn đọc được tên sự kiện. */
export const MIN_SLOT_MINUTES = 150;

/** Mọi `left` / `width` / `bar*` là phần trăm; `bar*` tính trong khối. */
export interface TimelineBlock {
  event: CalendarDayEvent;
  lane: number;
  left: number;
  width: number;
  barOffset: number;
  barWidth: number;
  ended: boolean;
}

export interface TimelineLayout {
  hours: { label: string; left: number }[];
  allDay: CalendarDayEvent[];
  blocks: TimelineBlock[];
  laneCount: number;
  /** `null` khi giờ hiện tại nằm ngoài khung. */
  nowLeft: number | null;
}

/** Khoảng phút trong ngày; `to = null` khi không biết giờ kết thúc (chạy tới hết khung). */
interface Segment {
  event: CalendarDayEvent;
  from: number;
  to: number | null;
}

interface Frame {
  start: number;
  end: number;
}

const nowMinutes = (now: Date) => now.getHours() * 60 + now.getMinutes();

function clockMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** `null` cho sự kiện cả ngày (hoặc không đọc được giờ). */
function toSegment(event: CalendarDayEvent): Segment | null {
  if (event.allDay === true) return null;
  const from = event.endsToday === true ? 0 : clockMinutes(event.start);
  if (from === null) return null;
  const end = clockMinutes(event.end);
  // Chỉ "00:00" mới là hết ngày; sự kiện dài 0 phút dừng ngay tại giờ bắt đầu.
  if (end === null) return { event, from, to: null };
  return { event, from, to: end === 0 ? MINUTES_PER_DAY : Math.max(end, from) };
}

function hasEnded(event: CalendarDayEvent, now: Date): boolean {
  const to = toSegment(event)?.to ?? null;
  return to !== null && to <= nowMinutes(now);
}

/** Sự kiện chưa kết thúc (đang diễn ra, sắp tới, cả ngày). */
export function remainingEvents(events: readonly CalendarDayEvent[], now: Date): CalendarDayEvent[] {
  return events.filter((event) => !hasEnded(event, now));
}

function frameFor(segments: readonly Segment[]): Frame {
  const starts = segments.map((s) => (s.event.endsToday === true ? (s.to ?? MINUTES_PER_DAY) - 60 : s.from));
  const ends = segments.map((s) => Math.max(s.to ?? 0, s.event.endsToday === true ? 0 : s.from + MIN_SLOT_MINUTES));
  const start = Math.floor(Math.max(0, Math.min(DAY_START_HOUR * 60, ...starts)) / 60) * 60;
  const end = Math.ceil(Math.min(MINUTES_PER_DAY, Math.max(DAY_END_HOUR * 60, ...ends)) / 60) * 60;
  return { start, end };
}

const percentIn = (frame: Frame, minutes: number) => ((minutes - frame.start) / (frame.end - frame.start)) * 100;

/** Xếp khối vào làn đầu tiên đã trống; trả khối mới và số làn. */
function placeBlocks(segments: readonly Segment[], frame: Frame, now: Date): { blocks: TimelineBlock[]; laneCount: number } {
  const laneEnds: number[] = [];
  const blocks = [...segments]
    .sort((a, b) => a.from - b.from)
    .map(({ event, from, to }) => {
      const barFrom = Math.max(from, frame.start);
      const barTo = Math.min(to ?? frame.end, frame.end);
      const slot = Math.max(barTo - barFrom, MIN_SLOT_MINUTES);
      const slotFrom = Math.min(barFrom, frame.end - slot);
      const free = laneEnds.findIndex((end) => end <= slotFrom);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = slotFrom + slot;
      return {
        event,
        lane,
        left: percentIn(frame, slotFrom),
        width: (slot / (frame.end - frame.start)) * 100,
        barOffset: ((barFrom - slotFrom) / slot) * 100,
        barWidth: ((barTo - barFrom) / slot) * 100,
        ended: hasEnded(event, now),
      };
    });
  return { blocks, laneCount: Math.max(1, laneEnds.length) };
}

function hourLabels(frame: Frame): TimelineLayout["hours"] {
  const labels: TimelineLayout["hours"] = [];
  for (let minutes = frame.start; minutes < frame.end; minutes += HOUR_LABEL_STEP * 60) {
    labels.push({ label: `${String(minutes / 60).padStart(2, "0")}:00`, left: percentIn(frame, minutes) });
  }
  return labels;
}

export function layoutTimeline(events: readonly CalendarDayEvent[], now: Date): TimelineLayout {
  const segments: Segment[] = [];
  const allDay: CalendarDayEvent[] = [];
  for (const event of events) {
    const segment = toSegment(event);
    if (segment) segments.push(segment);
    else allDay.push(event);
  }
  const frame = frameFor(segments);
  const current = nowMinutes(now);
  return {
    hours: hourLabels(frame),
    allDay,
    ...placeBlocks(segments, frame, now),
    nowLeft: current >= frame.start && current <= frame.end ? percentIn(frame, current) : null,
  };
}

/** `scrollLeft` để vạch "bây giờ" nằm giữa khung cuộn ngang. */
export function scrollLeftForNow(nowLeft: number | null, contentWidth: number, viewportWidth: number): number {
  if (nowLeft === null) return 0;
  const centered = (contentWidth * nowLeft) / 100 - viewportWidth / 2;
  return Math.max(0, Math.min(centered, contentWidth - viewportWidth));
}
