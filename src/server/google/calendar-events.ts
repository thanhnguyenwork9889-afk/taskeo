import "server-only";

// Phạm vi nạp như `drive-storage.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getCalendar`, sau khi đã thấy scope `calendar.readonly`, nên user chưa cấp quyền
// Calendar không bao giờ kéo theo `googleapis`. Import tĩnh duy nhất có I/O là `./granted-scopes`
// (Prisma). Chỉ đọc, không ghi lịch — không thêm scope mới.
//
// Chỉ import **kiểu** từ `googleapis`: bị xoá lúc compile (xem `drive-folders.ts`).
import type { calendar_v3 } from "googleapis";

import { CALENDAR_EVENT_FIELDS, TODAY_EVENTS_LIMIT, toTodayCalendarEvents } from "@/domain/calendar-events";
import type { CalendarEvent } from "@/domain/types";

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

/** Chỉ đọc lịch chính của user (T020 không cho chọn lịch phụ). */
const PRIMARY_CALENDAR_ID = "primary";

const LOG_MESSAGE = "[google/calendar] Không lấy được sự kiện hôm nay";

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

/** Cửa sổ một ngày để hỏi Google: xem `dayRangeInTimeZone` trong `@/domain/time-zone`. */
export interface TodayEventsWindow {
  /** Múi giờ IANA của thiết bị user: biên ngày và giờ hiển thị đều theo múi giờ này. */
  timeZone: string;
  /** RFC3339 UTC của 00:00 hôm nay. */
  timeMin: string;
  /** RFC3339 UTC của 00:00 hôm sau. */
  timeMax: string;
}

export type TodayEventsResult =
  | { status: "ok"; events: CalendarEvent[] }
  | { status: "not_connected" }
  | { status: "error" };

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
  const outcome = await runWithDeadline(
    async (signal): Promise<CalendarEvent[] | null> => {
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
          maxResults: TODAY_EVENTS_LIMIT,
          fields: CALENDAR_EVENT_FIELDS,
        },
        { signal },
      );
      const items: unknown = res.data.items;
      // `toTodayCalendarEvents` tự lọc phần tử lạ; ở đây chỉ chặn `items` vắng / sai kiểu.
      return Array.isArray(items) ? toTodayCalendarEvents(items, { timeZone: window.timeZone }) : [];
    },
    deps.totalTimeoutMs ?? CALENDAR_TOTAL_TIMEOUT_MS,
    "Quá hạn lấy sự kiện hôm nay từ Google Calendar",
  );

  if (outcome.ok) {
    return outcome.value === null ? { status: "not_connected" } : { status: "ok", events: outcome.value };
  }
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  console.error(LOG_MESSAGE, { userId, ...driveErrorLogFields(outcome.error) });
  return { status: "error" };
}
