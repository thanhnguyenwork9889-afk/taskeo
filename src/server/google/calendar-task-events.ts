import "server-only";

// Ghi sự kiện hạn chót công việc lên lịch `primary` (T030). Scope `calendar.events` — xin thêm theo
// từng bước qua `connectGoogleCalendarEvents`; đọc lịch vẫn ở `calendar-events.ts` (`calendar.readonly`).
//
// Cùng khuôn `calendar-events.ts`: `./client` và `googleapis` chỉ được import động trong
// `defaultDeps.getCalendar`, sau khi đã thấy scope `calendar.events`, nên user chưa cấp quyền ghi lịch
// không bao giờ kéo theo `googleapis`. Chỉ import **kiểu** từ `googleapis` (bị xoá lúc compile).
//
// Id sự kiện (T031 R1): suy ra **xác định** từ `(userId, taskId)` (SHA-256 → 16 byte đầu → base32hex
// 26 ký tự), không ngẫu nhiên. Nhờ vậy một insert đã tới Google nhưng phản hồi quá hạn, người dùng
// bấm lại → lần sau gặp đúng id đó (patch-khôi phục / 409) thay vì tạo sự kiện thứ hai.
//
// Log: đúng một dòng `{ userId, op, error, status }` mỗi lần thất bại. Tuyệt đối không log body
// (tiêu đề công việc là dữ liệu người dùng), id sự kiện, `message` / `config` của lỗi hay token.
import { createHash } from "node:crypto";

import type { calendar_v3 } from "googleapis";

import {
  CALENDAR_EVENT_ID_BYTES,
  calendarEventIdFromBytes,
  type TaskCalendarEventBody,
} from "@/domain/calendar-task-event";

import { runWithDeadline } from "@/core/google/deadline";
import { classifyDriveError, driveErrorLogFields, isSilentDriveError } from "@/core/google/drive-errors";
import { hasGoogleScope } from "@/core/google/granted-scopes";
import { GOOGLE_SCOPES } from "@/core/google/scopes";

/** Hạn tổng cho cả chuỗi kiểm scope → lấy client → (patch → patch-khôi phục → insert → patch-khôi phục). */
export const CALENDAR_WRITE_TOTAL_TIMEOUT_MS = 10_000;

/** Timeout cho mỗi request HTTP tới Calendar API (mọi request vẫn nằm trong hạn tổng). */
export const CALENDAR_WRITE_REQUEST_TIMEOUT_MS = 5_000;

const PRIMARY_CALENDAR_ID = "primary";
/** Sự kiện của chính user, không có khách mời: không gửi email thông báo nào. */
const SEND_UPDATES = "none";
const PATCH_FIELDS = "id,status";
const INSERT_FIELDS = "id";
const CANCELLED_STATUS = "cancelled";
/** Gửi kèm patch-khôi phục: đưa sự kiện đã huỷ (`cancelled`) của chính công việc này về lại lịch. */
const CONFIRMED_STATUS = "confirmed";
/** Tiền tố trong chuỗi băm id sự kiện: tách miền với mọi phép băm khác trên `(userId, taskId)`. */
const EVENT_ID_HASH_PREFIX = "taskeo-task-event";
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
  /**
   * Byte cho id sự kiện của công việc (`CALENDAR_EVENT_ID_BYTES` byte). Phải **xác định** theo
   * `(userId, taskId)`: cùng cặp → cùng byte, để lần gọi lại gặp đúng sự kiện đã tạo.
   */
  eventIdBytes(userId: string, taskId: string): Uint8Array;
  /** Ghi đè `CALENDAR_WRITE_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

export const defaultDeps: CalendarTaskEventsDeps = {
  hasCalendarEventsScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.calendarEvents),
  async getCalendar(userId) {
    const { getGoogleAuth } = await import("@/core/google/client");
    const auth = await getGoogleAuth(userId);
    const { google } = await import("googleapis");
    // retry: false — không để gaxios tự thử lại làm request treo quá hạn tổng.
    return google.calendar({ version: "v3", auth, timeout: CALENDAR_WRITE_REQUEST_TIMEOUT_MS, retry: false });
  },
  eventIdBytes: (userId, taskId) =>
    createHash("sha256")
      .update(`${EVENT_ID_HASH_PREFIX}:${userId}:${taskId}`)
      .digest()
      .subarray(0, CALENDAR_EVENT_ID_BYTES),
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

/** Patch-khôi phục vẫn không được sau khi insert báo 409: không biết sự kiện đang ở trạng thái nào. */
function restoreFailedError(): Error {
  const error = new Error("Không khôi phục được sự kiện hạn chót sau khi insert báo trùng id");
  error.name = "CalendarEventRestoreError";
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

/** Body patch: body sự kiện, kèm `status: "confirmed"` khi là patch-khôi phục. */
type PatchRequestBody = Readonly<TaskCalendarEventBody> & { readonly status?: typeof CONFIRMED_STATUS };

/** `events.patch`; 404 / 410 hoặc sự kiện (vẫn) đã huỷ → `"gone"`. Lỗi khác ném ra. */
async function sendPatch(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  requestBody: PatchRequestBody,
  signal: AbortSignal,
): Promise<"ok" | "gone"> {
  try {
    const res = await calendar.events.patch(
      {
        calendarId: PRIMARY_CALENDAR_ID,
        eventId,
        sendUpdates: SEND_UPDATES,
        fields: PATCH_FIELDS,
        requestBody,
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
 * Patch đồng bộ: **không** gửi `status`, nên sự kiện người dùng đã tự xoá trên Google (`cancelled`)
 * vẫn là `"gone"` — đổi tên công việc không được hồi sinh nó.
 */
function patchEvent(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  signal: AbortSignal,
): Promise<"ok" | "gone"> {
  return sendPatch(calendar, eventId, body, signal);
}

/**
 * Patch-khôi phục: gửi `status: "confirmed"` để đưa sự kiện đã huỷ của chính công việc này về lại
 * lịch và cập nhật body. Chỉ dùng với id xác định, khi người dùng chủ động bật lịch.
 */
function restoreEvent(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  signal: AbortSignal,
): Promise<"ok" | "gone"> {
  return sendPatch(calendar, eventId, { ...body, status: CONFIRMED_STATUS }, signal);
}

/** `events.insert` với id cho trước. 409 (id đã tồn tại) → `"conflict"`. Lỗi khác ném ra. */
async function insertEvent(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  signal: AbortSignal,
): Promise<"ok" | "conflict"> {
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
    return "ok";
  } catch (error) {
    if (hasStatus(error, CONFLICT_STATUSES)) return "conflict";
    throw error;
  }
}

/** Id xác định của sự kiện cho `(userId, taskId)`; nguồn byte không hợp lệ → ném `CalendarEventIdError`. */
function taskEventId(userId: string, body: Readonly<TaskCalendarEventBody>, deps: CalendarTaskEventsDeps): string {
  const eventId = calendarEventIdFromBytes(deps.eventIdBytes(userId, body.extendedProperties.private.taskeoTaskId));
  if (eventId === null) throw eventIdError();
  return eventId;
}

/**
 * Bảo đảm sự kiện với id xác định `eventId` tồn tại, đang hiện và mang `body`:
 * patch-khôi phục → (mất) insert → (409: lần gọi trước đã tạo / request song song) patch-khôi phục
 * thêm đúng một lần. Vẫn không được → ném `CalendarEventRestoreError`. Lỗi khác ném ra.
 */
async function restoreOrInsertEvent(
  calendar: CalendarTaskEventsClient,
  eventId: string,
  body: Readonly<TaskCalendarEventBody>,
  signal: AbortSignal,
): Promise<void> {
  if ((await restoreEvent(calendar, eventId, body, signal)) === "ok") return;
  signal.throwIfAborted();
  if ((await insertEvent(calendar, eventId, body, signal)) === "ok") return;
  signal.throwIfAborted();
  if ((await restoreEvent(calendar, eventId, body, signal)) === "ok") return;
  throw restoreFailedError();
}

/**
 * Tạo hoặc cập nhật sự kiện cả ngày của công việc trên lịch `primary`.
 *
 * - Có `existingEventId` (khác id xác định, vd. id ngẫu nhiên thời T030) → `events.patch` id đó,
 *   không gửi `status`; được → trả id đó. Đã mất (404 / 410 / `cancelled`) → sang bước dưới.
 * - Với id xác định D = id từ `(userId, taskId)` (xem `restoreOrInsertEvent`): patch-khôi phục D
 *   (`status: "confirmed"`); mất → `events.insert` với id D; insert 409 → patch-khôi phục D thêm
 *   một lần, vẫn không được → `error`. Trả D. Bấm lại sau một insert quá hạn nhưng đã tới Google
 *   gặp lại đúng D, không tạo sự kiện thứ hai.
 * - Mọi request nằm chung **một** hạn tổng `CALENDAR_WRITE_TOTAL_TIMEOUT_MS`.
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
    const eventId = taskEventId(userId, body, deps);
    // existingEventId === D: bỏ qua patch thường, đi thẳng patch-khôi phục (không patch D hai lần).
    if (existingEventId !== null && existingEventId !== eventId) {
      if ((await patchEvent(calendar, existingEventId, body, signal)) === "ok") {
        return { kind: "ok", eventId: existingEventId } as const;
      }
      signal.throwIfAborted();
    }
    await restoreOrInsertEvent(calendar, eventId, body, signal);
    return { kind: "ok", eventId } as const;
  });
}

/**
 * Cập nhật sự kiện đã có (đổi tên / hạn chót). Không gửi `status`: 404 / 410 / `cancelled` → `gone`
 * (không tạo lại, không khôi phục sự kiện người dùng đã tự xoá trên Google).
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
