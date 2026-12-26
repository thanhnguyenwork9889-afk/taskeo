import "server-only";

// Phạm vi nạp như `drive-storage.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getCalendar`, sau khi đã thấy scope `calendar.readonly`, nên user chưa cấp quyền Calendar
// không bao giờ kéo theo `googleapis`.
import type { calendar_v3 } from "googleapis";

import {
  CALENDAR_EVENT_FIELDS,
  RANGE_EVENTS_MAX_PAGES,
  RANGE_EVENTS_PAGE_SIZE,
  TODAY_EVENTS_LIMIT,
  toRangeCalendarEvents,
  toTodayCalendarEvents,
} from "@/shared/utils/dates/calendar-events";
import { dayInTimeZone } from "@/shared/utils/dates/time-zone";
import type { CalendarDayEvent, CalendarEvent, CalendarRangeEvent, ISODate } from "@/shared/types";

import { runWithDeadline } from "@/core/google/deadline";
// `classifyDriveError` / `driveErrorLogFields` / `isSilentDriveError` phân loại lỗi gaxios và lỗi của
// `./client` nói chung (không riêng Drive), nên dùng lại nguyên vẹn cho Calendar.
import { classifyDriveError, driveErrorLogFields, isRequestAbortedError, isSilentDriveError } from "@/core/google/drive-errors";
import { hasGoogleScope } from "@/core/google/oauth/granted-scopes";
import { GOOGLE_SCOPES } from "@/core/google/oauth/scopes";

/** Hạn tổng cho cả chuỗi kiểm tra scope → lấy client → đọc sự kiện. */
export const CALENDAR_TOTAL_TIMEOUT_MS = 10_000;

/** Timeout cho mỗi request HTTP tới Calendar API. */
const CALENDAR_REQUEST_TIMEOUT_MS = 5_000;

/** Chỉ đọc lịch chính của user. */
const PRIMARY_CALENDAR_ID = "primary";

/** Tuỳ chọn mỗi request. */
interface CalendarRequestOptions {
  signal?: AbortSignal;
}

/** Chỉ phần `events.list` của client Calendar v3 mà hàm dưới dùng (dễ giả lập trong test). */
export interface CalendarEventsClient {
  events: {
    list(
      params: calendar_v3.Params$Resource$Events$List,
      options?: CalendarRequestOptions,
    ): Promise<{ data: calendar_v3.Schema$Events }>;
  };
}

export interface CalendarEventsDeps {
  /** User đã cấp scope `calendar.readonly` chưa. */
  hasCalendarScope(userId: string): Promise<boolean>;
  /** Client Calendar v3 theo user. */
  getCalendar(userId: string): Promise<CalendarEventsClient>;
  /** Ghi đè `CALENDAR_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

const defaultDeps: CalendarEventsDeps = {
  hasCalendarScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.calendarRead),
  async getCalendar(userId) {
    const { getGoogleAuth } = await import("@/core/google/oauth/client");
    const auth = await getGoogleAuth(userId);
    const { google } = await import("googleapis");
    return google.calendar({ version: "v3", auth, timeout: CALENDAR_REQUEST_TIMEOUT_MS, retry: false });
  },
};

/** Cửa sổ nửa mở `[timeMin, timeMax)` để hỏi Google. */
export interface CalendarWindow {
  /** Múi giờ IANA của thiết bị user: biên ngày và giờ hiển thị đều theo múi giờ này. */
  timeZone: string;
  /** RFC3339 UTC của 00:00 ngày đầu cửa sổ. */
  timeMin: string;
  /** RFC3339 UTC của 00:00 ngày sau ngày cuối cửa sổ. */
  timeMax: string;
}

export type TodayEventsWindow = CalendarWindow;

/** Kết quả chung: `not_connected` và `error` không bao giờ mang chi tiết lỗi ra ngoài. */
type CalendarEventsOutcome<T extends CalendarEvent, Extra extends object = Record<never, never>> =
  | ({ status: "ok"; events: T[] } & Extra)
  | { status: "not_connected" }
  | { status: "error" };

/** Kết quả của `getTodayCalendarEvents` (thẻ "Lịch làm việc hôm nay"): luôn một trang. */
type TodayEventsResult = CalendarEventsOutcome<CalendarDayEvent>;

/** Kết quả của `getCalendarEventsInRange` (lưới tuần / tháng). */
type RangeEventsResult = CalendarEventsOutcome<CalendarRangeEvent, { truncated: boolean }>;

/**
 * Phần khác nhau giữa hai hàm xuất. `toEvents` là hàm thuần của `@/shared/utils/dates/calendar-events`: tự lọc phần
 * tử lạ, tự cắt theo `limit` mặc định khớp `maxResults`, không bao giờ ném.
 */
interface CalendarReadSpec<T extends CalendarEvent> {
  /** `maxResults` của mỗi trang. `maxResults × maxPages` phải khớp giới hạn mặc định của `toEvents`. */
  maxResults: number;
  /** Số lần gọi `events.list` tối đa (≥ 1). `1` = chỉ trang đầu, không bao giờ gửi `pageToken`. */
  maxPages: number;
  /** Chạy một lần trên `items` đã gộp của mọi trang (sắp xếp / cắt toàn cục). */
  toEvents(raw: readonly unknown[], window: CalendarWindow): T[];
  /** Dòng log duy nhất khi thất bại (chỉ kèm `userId` + tên lỗi đã phân loại + mã HTTP). */
  logMessage: string;
  /** `message` của `TimeoutError` khi quá hạn tổng. */
  timeoutMessage: string;
}

const TODAY_SPEC: CalendarReadSpec<CalendarDayEvent> = {
  maxResults: TODAY_EVENTS_LIMIT,
  maxPages: 1,
  toEvents: (raw, { timeZone, timeMin }) => {
    const day: ISODate | undefined = dayInTimeZone(timeMin, timeZone) ?? undefined;
    return toTodayCalendarEvents(raw, { timeZone, day });
  },
  logMessage: "[google/calendar] Không lấy được sự kiện hôm nay",
  timeoutMessage: "Quá hạn lấy sự kiện hôm nay từ Google Calendar",
};

const RANGE_SPEC: CalendarReadSpec<CalendarRangeEvent> = {
  maxResults: RANGE_EVENTS_PAGE_SIZE,
  maxPages: RANGE_EVENTS_MAX_PAGES,
  toEvents: (raw, { timeZone }) => toRangeCalendarEvents(raw, { timeZone }),
  logMessage: "[google/calendar] Không lấy được sự kiện trong khoảng",
  timeoutMessage: "Quá hạn lấy sự kiện trong khoảng từ Google Calendar",
};

/** Kết quả đọc thành công: sự kiện đã map và cờ "còn trang chưa đọc vì chạm trần". */
interface CalendarReadValue<T extends CalendarEvent> {
  events: T[];
  truncated: boolean;
}

/** Kết quả gom các trang `events.list`: `items` thô đã nối, `truncated` khi chạm trần mà còn token hợp lệ. */
interface EventPages {
  items: unknown[];
  truncated: boolean;
}

/**
 * Vòng phân trang của `readCalendarEvents`: gọi `events.list` theo `nextPageToken` → `pageToken`, tối đa
 * `maxPages` lần, nối `items` của mọi trang (trang có `items` vắng / sai kiểu thì bỏ).
 */
async function listEventPages(
  calendar: CalendarEventsClient,
  baseParams: calendar_v3.Params$Resource$Events$List,
  maxPages: number,
  signal: AbortSignal,
): Promise<EventPages> {
  const items: unknown[] = [];
  let pageToken: string | undefined;
  const sentTokens = new Set<string>();
  for (let pages = 1; ; pages += 1) {
    signal.throwIfAborted();
    const params = pageToken === undefined ? baseParams : { ...baseParams, pageToken };
    const res = await calendar.events.list(params, { signal });
    const pageItems: unknown = res.data.items;
    if (Array.isArray(pageItems)) items.push(...pageItems);

    const next: unknown = res.data.nextPageToken;
    if (typeof next !== "string" || next === "" || sentTokens.has(next)) return { items, truncated: false };
    if (pages >= maxPages) return { items, truncated: true };
    sentTokens.add(next);
    pageToken = next;
  }
}

/**
 * Đường đọc dùng chung của hai hàm xuất: kiểm scope → `getCalendar` → `events.list` theo trang
 * (`nextPageToken` → `pageToken`, tối đa `spec.maxPages` lần), tất cả trong một hạn tổng
 * `CALENDAR_TOTAL_TIMEOUT_MS` và cùng một `signal`.
 */
async function readCalendarEvents<T extends CalendarEvent>(
  userId: string,
  window: CalendarWindow,
  deps: CalendarEventsDeps,
  spec: CalendarReadSpec<T>,
): Promise<CalendarEventsOutcome<T, { truncated: boolean }>> {
  const outcome = await runWithDeadline(
    async (signal): Promise<CalendarReadValue<T> | null> => {
      if (!(await deps.hasCalendarScope(userId))) return null;
      signal.throwIfAborted();
      const calendar = await deps.getCalendar(userId);

      const baseParams = {
        calendarId: PRIMARY_CALENDAR_ID,
        // `singleEvents: true` bung sự kiện lặp thành từng lần riêng, và là điều kiện bắt buộc của `orderBy:
        // "startTime"` — lệch một trong hai thì Google trả 400.
        singleEvents: true,
        orderBy: "startTime",
        showDeleted: false,
        timeMin: window.timeMin,
        timeMax: window.timeMax,
        // Múi giờ của phản hồi; sự kiện cả ngày vẫn về dạng `date` nên không ảnh hưởng.
        timeZone: window.timeZone,
        maxResults: spec.maxResults,
        fields: CALENDAR_EVENT_FIELDS,
      } satisfies calendar_v3.Params$Resource$Events$List;

      const { items, truncated } = await listEventPages(calendar, baseParams, spec.maxPages, signal);
      return { events: spec.toEvents(items, window), truncated };
    },
    deps.totalTimeoutMs ?? CALENDAR_TOTAL_TIMEOUT_MS,
    spec.timeoutMessage,
  );

  if (outcome.ok) {
    return outcome.value === null ? { status: "not_connected" } : { status: "ok", ...outcome.value };
  }
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  if (!isRequestAbortedError(outcome.error)) console.error(spec.logMessage, { userId, ...driveErrorLogFields(outcome.error) });
  return { status: "error" };
}

/**
 * Sự kiện trong `window` của lịch `primary`, đã đổi sang `CalendarEvent` cho thẻ "Lịch làm việc hôm nay"
 * (`toTodayCalendarEvents`).
 * - Chưa có scope `calendar.readonly` → `not_connected`, không gọi `getCalendar` (không nạp `googleapis`).
 * - `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log.
 * - Google không trả `items` (hoặc trả thứ không phải mảng) → `ok` với danh sách rỗng: lịch trống là trạng
 *   thái bình thường, không phải lỗi.
 * - Lỗi khác hoặc quá hạn tổng 10 s → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân loại và mã
 *   HTTP (không bao giờ `message` / `config` / URL / token).
 */
export async function getTodayCalendarEvents(
  userId: string,
  window: TodayEventsWindow,
  deps: CalendarEventsDeps = defaultDeps,
): Promise<TodayEventsResult> {
  const result = await readCalendarEvents(userId, window, deps, TODAY_SPEC);
  // Một trang nên `truncated` vô nghĩa ở đây: bỏ để hình dạng kết quả today không đổi.
  return result.status === "ok" ? { status: "ok", events: result.events } : result;
}

/**
 * Sự kiện trong `window` của lịch `primary`, đã đổi sang `CalendarRangeEvent` cho lưới tuần / tháng
 * (`toRangeCalendarEvents`): mỗi sự kiện mang thêm khoảng ngày `date` → `endDate` inclusive hai đầu để
 * `@/modules/calendar/services/calendar-grid` rải vào từng ô ngày. Cùng đường code với
 * `getTodayCalendarEvents` (xem `readCalendarEvents`) nên cùng bất biến:
 * - Chưa có scope `calendar.readonly` → `not_connected`, không gọi `getCalendar` (không nạp `googleapis`).
 * - `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log.
 * - Google không trả `items` (hoặc trả thứ không phải mảng) → `ok` với danh sách rỗng: cửa sổ trống là trạng
 *   thái bình thường, không phải lỗi.
 * - Lỗi khác hoặc quá hạn tổng 10 s → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân loại và mã
 *   HTTP (không bao giờ `message` / `config` / URL / token).
 */
export async function getCalendarEventsInRange(
  userId: string,
  window: CalendarWindow,
  deps: CalendarEventsDeps = defaultDeps,
): Promise<RangeEventsResult> {
  return readCalendarEvents(userId, window, deps, RANGE_SPEC);
}
