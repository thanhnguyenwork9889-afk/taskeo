import "server-only";

// Phạm vi nạp như `drive-storage.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getCalendar`, sau khi đã thấy scope `calendar.readonly`, nên user chưa cấp quyền
// Calendar không bao giờ kéo theo `googleapis`. Import tĩnh duy nhất có I/O là `./granted-scopes`
// (Prisma). File này chỉ đọc lịch nên chỉ cần `calendar.readonly`; ghi sự kiện hạn chót công việc
// (scope `calendar.events`, T030) nằm riêng ở `calendar-task-events.ts`.
//
// Chỉ import **kiểu** từ `googleapis`: bị xoá lúc compile (xem `drive-folders.ts`).
import type { calendar_v3 } from "googleapis";

import {
  CALENDAR_EVENT_FIELDS,
  RANGE_EVENTS_PAGE_SIZE,
  TODAY_EVENTS_LIMIT,
  toRangeCalendarEvents,
  toTodayCalendarEvents,
} from "@/domain/calendar-events";
import type { CalendarEvent, CalendarRangeEvent } from "@/domain/types";

import { runWithDeadline } from "./deadline";
// `classifyDriveError` / `driveErrorLogFields` / `isSilentDriveError` phân loại lỗi gaxios và lỗi
// của `./client` nói chung (không riêng Drive), nên dùng lại nguyên vẹn cho Calendar.
import { classifyDriveError, driveErrorLogFields, isSilentDriveError } from "./drive-errors";
import { hasGoogleScope } from "./granted-scopes";
import { GOOGLE_SCOPES } from "./scopes";

/** Hạn tổng cho cả chuỗi kiểm tra scope → lấy client → đọc sự kiện. */
export const CALENDAR_TOTAL_TIMEOUT_MS = 10_000;

/** Timeout cho mỗi request HTTP tới Calendar API. */
export const CALENDAR_REQUEST_TIMEOUT_MS = 5_000;

/** Chỉ đọc lịch chính của user (T020 / T021 không cho chọn lịch phụ). */
const PRIMARY_CALENDAR_ID = "primary";

/**
 * Tuỳ chọn mỗi request. `signal` đi vào `MethodOptions` của googleapis (kế thừa `RequestInit`),
 * được gaxios 8 gộp với signal timeout của nó (`AbortSignal.any`) → huỷ request HTTP thật.
 */
export interface CalendarRequestOptions {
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
  /** Client Calendar v3 theo user. Có thể ném `GoogleNotConnectedError`. */
  getCalendar(userId: string): Promise<CalendarEventsClient>;
  /** Ghi đè `CALENDAR_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

export const defaultDeps: CalendarEventsDeps = {
  hasCalendarScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.calendarRead),
  async getCalendar(userId) {
    const { getGoogleAuth } = await import("./client");
    const auth = await getGoogleAuth(userId);
    const { google } = await import("googleapis");
    // retry: false — googleapis mặc định retry GET khi 5xx/429, làm request đọc lịch treo quá hạn tổng.
    return google.calendar({ version: "v3", auth, timeout: CALENDAR_REQUEST_TIMEOUT_MS, retry: false });
  },
};

/**
 * Cửa sổ nửa mở `[timeMin, timeMax)` để hỏi Google. Một ngày: `dayRangeInTimeZone`;
 * nhiều ngày (tuần / tháng): `rangeInTimeZone` — cả hai ở `@/domain/time-zone`.
 */
export interface CalendarWindow {
  /** Múi giờ IANA của thiết bị user: biên ngày và giờ hiển thị đều theo múi giờ này. */
  timeZone: string;
  /** RFC3339 UTC của 00:00 ngày đầu cửa sổ. */
  timeMin: string;
  /** RFC3339 UTC của 00:00 ngày sau ngày cuối cửa sổ. */
  timeMax: string;
}

/** Tên của T020 cho cửa sổ một ngày: giữ nguyên để nơi gọi `getTodayCalendarEvents` không phải đổi. */
export type TodayEventsWindow = CalendarWindow;

/** Kết quả chung: `not_connected` và `error` không bao giờ mang chi tiết lỗi ra ngoài. */
export type CalendarEventsOutcome<T extends CalendarEvent> =
  | { status: "ok"; events: T[] }
  | { status: "not_connected" }
  | { status: "error" };

/** Kết quả của `getTodayCalendarEvents` (thẻ "Lịch làm việc hôm nay"). */
export type TodayEventsResult = CalendarEventsOutcome<CalendarEvent>;

/** Kết quả của `getCalendarEventsInRange` (lưới tuần / tháng). */
export type RangeEventsResult = CalendarEventsOutcome<CalendarRangeEvent>;

/**
 * Phần khác nhau giữa hai hàm xuất. `toEvents` là hàm thuần của `@/domain/calendar-events`:
 * tự lọc phần tử lạ, tự cắt theo `limit` mặc định khớp `maxResults`, không bao giờ ném.
 */
interface CalendarReadSpec<T extends CalendarEvent> {
  /** `maxResults` của trang đầu; phải khớp giới hạn mặc định của `toEvents`. */
  maxResults: number;
  toEvents(raw: readonly unknown[], timeZone: string): T[];
  /** Dòng log duy nhất khi thất bại (chỉ kèm `userId` + tên lỗi đã phân loại + mã HTTP). */
  logMessage: string;
  /** `message` của `TimeoutError` khi quá hạn tổng. */
  timeoutMessage: string;
}

const TODAY_SPEC: CalendarReadSpec<CalendarEvent> = {
  maxResults: TODAY_EVENTS_LIMIT,
  toEvents: (raw, timeZone) => toTodayCalendarEvents(raw, { timeZone }),
  logMessage: "[google/calendar] Không lấy được sự kiện hôm nay",
  timeoutMessage: "Quá hạn lấy sự kiện hôm nay từ Google Calendar",
};

const RANGE_SPEC: CalendarReadSpec<CalendarRangeEvent> = {
  maxResults: RANGE_EVENTS_PAGE_SIZE,
  toEvents: (raw, timeZone) => toRangeCalendarEvents(raw, { timeZone }),
  logMessage: "[google/calendar] Không lấy được sự kiện trong khoảng",
  timeoutMessage: "Quá hạn lấy sự kiện trong khoảng từ Google Calendar",
};

/**
 * Đường đọc dùng chung của hai hàm xuất: kiểm scope → `getCalendar` → một `events.list` duy nhất,
 * tất cả trong hạn tổng `CALENDAR_TOTAL_TIMEOUT_MS`. Hai hàm chỉ khác `maxResults`, hàm map và
 * hai chuỗi thông báo (`CalendarReadSpec`); mọi bất biến an toàn nằm ở đây nên không lệch nhau.
 *
 * `null` từ `work` nghĩa là chưa có scope — phân biệt được với "có scope, lịch trống" (`[]`).
 * Không bao giờ ném.
 */
async function readCalendarEvents<T extends CalendarEvent>(
  userId: string,
  window: CalendarWindow,
  deps: CalendarEventsDeps,
  spec: CalendarReadSpec<T>,
): Promise<CalendarEventsOutcome<T>> {
  const outcome = await runWithDeadline(
    async (signal): Promise<T[] | null> => {
      if (!(await deps.hasCalendarScope(userId))) return null;
      signal.throwIfAborted();
      const calendar = await deps.getCalendar(userId);
      signal.throwIfAborted();
      const res = await calendar.events.list(
        {
          calendarId: PRIMARY_CALENDAR_ID,
          // `singleEvents: true` bung sự kiện lặp thành từng lần riêng, và là **điều kiện bắt buộc**
          // của `orderBy: "startTime"` — lệch một trong hai thì Google trả 400.
          singleEvents: true,
          orderBy: "startTime",
          showDeleted: false,
          timeMin: window.timeMin,
          timeMax: window.timeMax,
          // Múi giờ của phản hồi; sự kiện cả ngày vẫn về dạng `date` nên không ảnh hưởng.
          timeZone: window.timeZone,
          maxResults: spec.maxResults,
          fields: CALENDAR_EVENT_FIELDS,
        },
        { signal },
      );
      const items: unknown = res.data.items;
      // `spec.toEvents` tự lọc phần tử lạ; ở đây chỉ chặn `items` vắng / sai kiểu.
      return Array.isArray(items) ? spec.toEvents(items, window.timeZone) : [];
    },
    deps.totalTimeoutMs ?? CALENDAR_TOTAL_TIMEOUT_MS,
    spec.timeoutMessage,
  );

  if (outcome.ok) {
    return outcome.value === null ? { status: "not_connected" } : { status: "ok", events: outcome.value };
  }
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  console.error(spec.logMessage, { userId, ...driveErrorLogFields(outcome.error) });
  return { status: "error" };
}

/**
 * Sự kiện trong `window` của lịch `primary`, đã đổi sang `CalendarEvent` cho thẻ
 * "Lịch làm việc hôm nay" (`toTodayCalendarEvents`).
 *
 * - Chưa có scope `calendar.readonly` → `not_connected`, không gọi `getCalendar` (không nạp `googleapis`).
 * - `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log.
 * - Google không trả `items` (hoặc trả thứ không phải mảng) → `ok` với danh sách rỗng: lịch trống
 *   là trạng thái bình thường, không phải lỗi.
 * - Lỗi khác hoặc quá hạn tổng 10 s → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân
 *   loại và mã HTTP (không bao giờ `message` / `config` / URL / token).
 *
 * Không bao giờ ném. Hết hạn thì request đang bay bị huỷ; kết quả muộn bị bỏ qua.
 *
 * Giới hạn đã biết: chỉ lịch `primary` và chỉ trang đầu (`maxResults = TODAY_EVENTS_LIMIT`,
 * `nextPageToken` bị bỏ qua — thẻ cũng chỉ hiện tối đa bấy nhiêu dòng); không cache nên mỗi lần
 * tải thẻ là một `events.list` (T73); bước refresh token trong `getGoogleAuth` không nhận signal
 * nên có thể chạy tiếp ở nền sau khi hết hạn.
 */
export async function getTodayCalendarEvents(
  userId: string,
  window: TodayEventsWindow,
  deps: CalendarEventsDeps = defaultDeps,
): Promise<TodayEventsResult> {
  return readCalendarEvents(userId, window, deps, TODAY_SPEC);
}

/**
 * Sự kiện trong `window` của lịch `primary`, đã đổi sang `CalendarRangeEvent` cho lưới tuần /
 * tháng (`toRangeCalendarEvents`): mỗi sự kiện mang thêm khoảng ngày `date` → `endDate`
 * **inclusive hai đầu** để `@/domain/calendar-grid` rải vào từng ô ngày.
 *
 * Cùng đường code với `getTodayCalendarEvents` (xem `readCalendarEvents`) nên cùng bất biến:
 *
 * - Chưa có scope `calendar.readonly` → `not_connected`, không gọi `getCalendar` (không nạp `googleapis`).
 * - `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log.
 * - Google không trả `items` (hoặc trả thứ không phải mảng) → `ok` với danh sách rỗng: cửa sổ
 *   trống là trạng thái bình thường, không phải lỗi.
 * - Lỗi khác hoặc quá hạn tổng 10 s → `error`, log đúng một dòng gồm `userId`, tên lỗi đã phân
 *   loại và mã HTTP (không bao giờ `message` / `config` / URL / token).
 *
 * Không bao giờ ném. Hết hạn thì request đang bay bị huỷ; kết quả muộn bị bỏ qua.
 *
 * Giới hạn đã biết: chỉ lịch `primary` và **chỉ trang đầu** — `maxResults = RANGE_EVENTS_LIMIT`,
 * `nextPageToken` bị bỏ qua. Cửa sổ có nhiều sự kiện hơn trần sẽ **mất phần đuôi cửa sổ**: vì
 * `orderBy: "startTime"` nên phần bị mất là các ngày cuối, các ngày đầu vẫn đủ. Không cache nên
 * mỗi lần đổi cửa sổ là một `events.list` (T73); bước refresh token trong `getGoogleAuth` không
 * nhận signal nên có thể chạy tiếp ở nền sau khi hết hạn.
 */
export async function getCalendarEventsInRange(
  userId: string,
  window: CalendarWindow,
  deps: CalendarEventsDeps = defaultDeps,
): Promise<RangeEventsResult> {
  return readCalendarEvents(userId, window, deps, RANGE_SPEC);
}
