import "server-only";

// Ghi sự kiện hạn chót công việc lên lịch `primary` (T030). Scope `calendar.events` — xin thêm theo
// từng bước qua `connectGoogleCalendarEvents`; đọc lịch vẫn ở `calendar-events.ts` (`calendar.readonly`).
//
// Cùng khuôn `calendar-events.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getCalendar`, sau khi đã thấy scope `calendar.events`, nên user chưa cấp quyền ghi lịch
// không bao giờ kéo theo `googleapis`. Chỉ import **kiểu** từ `googleapis` (bị xoá lúc compile).
//
// Log: đúng một dòng `{ userId, op, error, status }` mỗi lần thất bại. Tuyệt đối không log body
// (tiêu đề công việc là dữ liệu người dùng), id sự kiện, `message` / `config` của lỗi hay token.
import type { calendar_v3 } from "googleapis";

import {
  CALENDAR_EVENT_ID_BYTES,
  calendarEventIdFromBytes,
  type TaskCalendarEventBody,
} from "@/domain/calendar-task-event";

import { runWithDeadline } from "./deadline";
import { classifyDriveError, driveErrorLogFields, isSilentDriveError } from "./drive-errors";
import { hasGoogleScope } from "./granted-scopes";
import { GOOGLE_SCOPES } from "./scopes";

/** Hạn tổng cho cả chuỗi kiểm scope → lấy client → (patch → insert). */
export const CALENDAR_WRITE_TOTAL_TIMEOUT_MS = 10_000;

/** Timeout cho mỗi request HTTP tới Calendar API (patch + insert vẫn nằm trong hạn tổng). */
export const CALENDAR_WRITE_REQUEST_TIMEOUT_MS = 5_000;

const PRIMARY_CALENDAR_ID = "primary";
/** Sự kiện của chính user, không có khách mời: không gửi email thông báo nào. */
const SEND_UPDATES = "none";
const PATCH_FIELDS = "id,status";
const INSERT_FIELDS = "id";
const CANCELLED_STATUS = "cancelled";
/** Sự kiện không còn (đã xoá hẳn / đã xoá trước đó). */
const GONE_STATUSES: ReadonlySet<number> = new Set([404, 410]);
/** `events.insert` với id đã tồn tại. */
const CONFLICT_STATUSES: ReadonlySet<number> = new Set([409]);

const LOG_MESSAGE = "[google/calendar] Không ghi được sự kiện hạn chót công việc";
const TIMEOUT_MESSAGE = "Quá hạn ghi sự kiện hạn chót lên Google Calendar";

/** Tuỳ chọn mỗi request: `signal` được gaxios gộp với signal timeout của nó → huỷ request HTTP thật. */
export interface CalendarWriteRequestOptions {
  signal?: AbortSignal;
}

/** Chỉ phần `events.insert` / `patch` / `delete` của client Calendar v3 mà file này dùng. */
export interface CalendarTaskEventsClient {
  events: {
    insert(
      params: calendar_v3.Params$Resource$Events$Insert,
      options?: CalendarWriteRequestOptions,
    ): Promise<{ data: calendar_v3.Schema$Event }>;
    patch(
      params: calendar_v3.Params$Resource$Events$Patch,
      options?: CalendarWriteRequestOptions,
    ): Promise<{ data: calendar_v3.Schema$Event }>;
    delete(params: calendar_v3.Params$Resource$Events$Delete, options?: CalendarWriteRequestOptions): Promise<unknown>;
  };
}

export interface CalendarTaskEventsDeps {
  /** User đã cấp scope `calendar.events` chưa. */
  hasCalendarEventsScope(userId: string): Promise<boolean>;
  /** Client Calendar v3 theo user. Có thể ném `GoogleNotConnectedError`. */
  getCalendar(userId: string): Promise<CalendarTaskEventsClient>;
  /** Byte ngẫu nhiên cho id sự kiện tự sinh (`CALENDAR_EVENT_ID_BYTES` byte). */
  randomEventIdBytes(): Uint8Array;
  /** Ghi đè `CALENDAR_WRITE_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

export const defaultDeps: CalendarTaskEventsDeps = {
  hasCalendarEventsScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.calendarEvents),
  async getCalendar(userId) {
    const { getGoogleAuth } = await import("./client");
    const auth = await getGoogleAuth(userId);
    const { google } = await import("googleapis");
    // retry: false — không để gaxios tự thử lại làm request treo quá hạn tổng.
    return google.calendar({ version: "v3", auth, timeout: CALENDAR_WRITE_REQUEST_TIMEOUT_MS, retry: false });
  },
  randomEventIdBytes: () => crypto.getRandomValues(new Uint8Array(CALENDAR_EVENT_ID_BYTES)),
};

type CalendarWriteOp = "upsert" | "patch" | "delete";

type NotConnected = { kind: "not_connected" };
type WriteFailed = { kind: "error" };

/** Kết quả của `upsertTaskCalendarEvent`: `eventId` là id cần lưu vào `Task.calendarEventId`. */
export type UpsertTaskCalendarEventResult = { kind: "ok"; eventId: string } | NotConnected | WriteFailed;

/** Kết quả của `patchTaskCalendarEvent` / `deleteTaskCalendarEvent`; `gone` = sự kiện không còn. */
export type TaskCalendarEventChangeResult = { kind: "ok" } | { kind: "gone" } | NotConnected | WriteFailed;

const NOT_CONNECTED: NotConnected = { kind: "not_connected" };
const WRITE_FAILED: WriteFailed = { kind: "error" };

function eventIdError(): Error {
  const error = new Error("Không sinh được id sự kiện hợp lệ");
  error.name = "CalendarEventIdError";
  return error;
}

function hasStatus(error: unknown, statuses: ReadonlySet<number>): boolean {
  const info = classifyDriveError(error);
  return info.kind === "google" && info.status !== undefined && statuses.has(info.status);
}

/**
 * Khung chung: kiểm scope → `getCalendar` → `work`, tất cả trong một hạn tổng; không bao giờ ném.
 * Chưa có scope → `not_connected` mà không gọi `getCalendar` (không nạp `googleapis`).
 * Lỗi "cần kết nối lại" (chưa kết nối / thiếu scope / token bị thu hồi) → `not_connected`, không log.
 * Lỗi khác / quá hạn → `error`, log đúng một dòng an toàn.
 */
async function runCalendarWrite<T>(
  userId: string,
  op: CalendarWriteOp,
  deps: CalendarTaskEventsDeps,
  work: (calendar: CalendarTaskEventsClient, signal: AbortSignal) => Promise<T>,
): Promise<T | NotConnected | WriteFailed> {
  const outcome = await runWithDeadline(
    async (signal): Promise<T | NotConnected> => {
      if (!(await deps.hasCalendarEventsScope(userId))) return NOT_CONNECTED;
      signal.throwIfAborted();
      const calendar = await deps.getCalendar(userId);
      signal.throwIfAborted();
      return work(calendar, signal);
    },
    deps.totalTimeoutMs ?? CALENDAR_WRITE_TOTAL_TIMEOUT_MS,
    TIMEOUT_MESSAGE,
  );
  if (outcome.ok) return outcome.value;
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return NOT_CONNECTED;
  console.error(LOG_MESSAGE, { userId, op, ...driveErrorLogFields(outcome.error) });
  return WRITE_FAILED;
}

/** `events.patch`; 404 / 410 hoặc sự kiện đã huỷ → `"gone"`. Lỗi khác ném ra. */
async function patchEvent(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  signal: AbortSignal,
): Promise<"ok" | "gone"> {
  try {
    const res = await calendar.events.patch(
      {
        calendarId: PRIMARY_CALENDAR_ID,
        eventId,
        sendUpdates: SEND_UPDATES,
        fields: PATCH_FIELDS,
        requestBody: body,
      },
      { signal },
    );
    return res.data.status === CANCELLED_STATUS ? "gone" : "ok";
  } catch (error) {
    if (hasStatus(error, GONE_STATUSES)) return "gone";
    throw error;
  }
}

/**
 * `events.insert` với id tự sinh; trả id đó. 409 nghĩa là chính id này đã tồn tại (cùng id bị gửi
 * lại trong lần gọi này) nên coi là thành công. Lỗi khác ném ra.
 *
 * Giới hạn: id sinh mới mỗi lần gọi và không lưu trước insert, nên 409 KHÔNG chống trùng giữa các
 * lần gọi — insert quá hạn nhưng đã tới Google rồi người dùng bấm lại → sự kiện thứ hai, sự kiện
 * đầu mồ côi (T030 R1, để sau).
 */
async function insertEvent(
  calendar: CalendarTaskEventsClient,
  body: Readonly<TaskCalendarEventBody>,
  deps: CalendarTaskEventsDeps,
  signal: AbortSignal,
): Promise<string> {
  const eventId = calendarEventIdFromBytes(deps.randomEventIdBytes());
  if (eventId === null) throw eventIdError();
  try {
    await calendar.events.insert(
      {
        calendarId: PRIMARY_CALENDAR_ID,
        sendUpdates: SEND_UPDATES,
        fields: INSERT_FIELDS,
        requestBody: { ...body, id: eventId },
      },
      { signal },
    );
  } catch (error) {
    if (!hasStatus(error, CONFLICT_STATUSES)) throw error;
  }
  return eventId;
}

/**
 * Tạo hoặc cập nhật sự kiện cả ngày của công việc trên lịch `primary`.
 *
 * - Có `existingEventId` → `events.patch`; sự kiện đã mất (404 / 410 / `cancelled`) → tạo mới.
 * - Chưa có → `events.insert` với id tự sinh (base32hex); insert 409 (cùng id gửi lại) → coi như
 *   đã tạo. Không chống trùng giữa hai lần gọi (xem `insertEvent`).
 * - Patch và insert nằm chung **một** hạn tổng `CALENDAR_WRITE_TOTAL_TIMEOUT_MS`.
 * - Chưa có scope `calendar.events` / chưa kết nối / token bị thu hồi → `not_connected`, không log.
 * - Lỗi khác hoặc quá hạn → `error`, log một dòng `{ userId, op, error, status }`.
 *
 * Không bao giờ ném. Không đổi `body`.
 */
export async function upsertTaskCalendarEvent(
  userId: string,
  existingEventId: string | null,
  body: Readonly<TaskCalendarEventBody>,
  deps: CalendarTaskEventsDeps = defaultDeps,
): Promise<UpsertTaskCalendarEventResult> {
  return runCalendarWrite(userId, "upsert", deps, async (calendar, signal) => {
    if (existingEventId !== null) {
      if ((await patchEvent(calendar, existingEventId, body, signal)) === "ok") {
        return { kind: "ok", eventId: existingEventId } as const;
      }
      signal.throwIfAborted();
    }
    return { kind: "ok", eventId: await insertEvent(calendar, body, deps, signal) } as const;
  });
}

/**
 * Cập nhật sự kiện đã có (đổi tên / hạn chót). 404 / 410 / `cancelled` → `gone` (không tạo lại).
 * Cùng bất biến với `upsertTaskCalendarEvent`. Không bao giờ ném.
 */
export async function patchTaskCalendarEvent(
  userId: string,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  deps: CalendarTaskEventsDeps = defaultDeps,
): Promise<TaskCalendarEventChangeResult> {
  return runCalendarWrite(userId, "patch", deps, async (calendar, signal) => ({
    kind: await patchEvent(calendar, eventId, body, signal),
  }));
}

/**
 * Xoá sự kiện của công việc. 404 / 410 → `gone` (đã mất từ trước).
 * Cùng bất biến với `upsertTaskCalendarEvent`. Không bao giờ ném.
 */
export async function deleteTaskCalendarEvent(
  userId: string,
  eventId: string,
  deps: CalendarTaskEventsDeps = defaultDeps,
): Promise<TaskCalendarEventChangeResult> {
  return runCalendarWrite(userId, "delete", deps, async (calendar, signal) => {
    try {
      await calendar.events.delete({ calendarId: PRIMARY_CALENDAR_ID, eventId, sendUpdates: SEND_UPDATES }, { signal });
      return { kind: "ok" } as const;
    } catch (error) {
      if (hasStatus(error, GONE_STATUSES)) return { kind: "gone" } as const;
      throw error;
    }
  });
}
