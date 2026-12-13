// Hàm thuần cho việc đẩy hạn chót công việc lên Google Calendar (T030): dựng body sự kiện cả ngày,
// mã lỗi dùng chung giữa route và client, id sự kiện theo quy tắc Google.
// Không import `googleapis`: kiểu body khai theo cấu trúc, đủ để gán vào `calendar_v3.Schema$Event`
// ở `server/google/`. Không I/O, không đọc đồng hồ, không đọc nguồn ngẫu nhiên toàn cục.
//
// Sự kiện cả ngày theo ngày của `dueDate` (YYYY-MM-DD, cùng quy ước `dueDateToDb` / `dueDateFromDb`),
// không gửi `timeZone`. `end.date` là **exclusive** theo Google nên bằng hạn chót + 1 ngày.

import { addIsoDays } from "@/shared/utils/calendar-window";
import type { ISODate, Task } from "@/shared/types/types";

/** Mã lỗi 409: công việc chưa có hạn chót nên không bật lịch được. */
export const NO_DUE_DATE_CODE = "no_due_date";

/** Mã lỗi 403: người dùng chưa cấp scope `calendar.events` (gồm token đã bị thu hồi). */
export const CALENDAR_EVENTS_NOT_CONNECTED_CODE = "calendar_events_not_connected";

/** Phần công việc cần để dựng sự kiện; `dueDate` đã được kiểm khác `null` ở lớp gọi. */
export interface TaskCalendarEventSource {
  id: Task["id"];
  title: Task["title"];
  dueDate: ISODate;
}

/** Body `events.insert` / `events.patch` cho một sự kiện cả ngày của công việc. */
export interface TaskCalendarEventBody {
  summary: string;
  start: { date: ISODate };
  end: { date: ISODate };
  /** Không chặn lịch rảnh / bận. */
  transparency: "transparent";
  extendedProperties: { private: { taskeoTaskId: string } };
}

export function buildTaskCalendarEvent(task: Readonly<TaskCalendarEventSource>): TaskCalendarEventBody {
  return {
    summary: task.title,
    start: { date: task.dueDate },
    end: { date: addIsoDays(task.dueDate, 1) },
    transparency: "transparent",
    extendedProperties: { private: { taskeoTaskId: task.id } },
  };
}

// Quy tắc id sự kiện của Google Calendar: ký tự base32hex chữ thường (a–v, 0–9), dài 5–1024.
const BASE32HEX = "0123456789abcdefghijklmnopqrstuv";
const BITS_PER_CHAR = 5;
const BITS_PER_BYTE = 8;
const EVENT_ID_MIN_LENGTH = 5;
const EVENT_ID_MAX_LENGTH = 1024;
const EVENT_ID_PATTERN = /^[0-9a-v]+$/;

/** Số byte dùng cho một id sự kiện (128 bit → 26 ký tự). */
export const CALENDAR_EVENT_ID_BYTES = 16;

/** `value` có phải id sự kiện Google hợp lệ không (a–v, 0–9, dài 5–1024). */
export function isCalendarEventId(value: string): boolean {
  return value.length >= EVENT_ID_MIN_LENGTH && value.length <= EVENT_ID_MAX_LENGTH && EVENT_ID_PATTERN.test(value);
}

/**
 * Mã hoá `bytes` thành id sự kiện base32hex chữ thường, không đệm. Server tự đặt id cho
 * `events.insert`: Google từ chối (409) khi **cùng một id** bị gửi lại (kể cả id của sự kiện đã
 * xoá). Server suy ra byte **xác định** từ `(userId, taskId)` (SHA-256, `CALENDAR_EVENT_ID_BYTES`
 * byte đầu) nên mỗi công việc có đúng một id: insert đã tới Google nhưng phản hồi quá hạn, người
 * dùng bấm lại sẽ gặp lại chính sự kiện đó thay vì tạo sự kiện thứ hai. Nguồn byte do lớp gọi tiêm
 * vào; hàm này thuần, không băm, không đọc nguồn ngẫu nhiên.
 * Trả `null` khi số byte cho id ngoài khoảng 5–1024 ký tự (dưới 3 byte hoặc trên 640 byte).
 */
export function calendarEventIdFromBytes(bytes: Readonly<Uint8Array>): string | null {
  let id = "";
  let buffer = 0;
  let bufferedBits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << BITS_PER_BYTE) | byte) & 0xfff;
    bufferedBits += BITS_PER_BYTE;
    while (bufferedBits >= BITS_PER_CHAR) {
      bufferedBits -= BITS_PER_CHAR;
      id += BASE32HEX[(buffer >> bufferedBits) & 0x1f];
    }
  }
  if (bufferedBits > 0) id += BASE32HEX[(buffer << (BITS_PER_CHAR - bufferedBits)) & 0x1f];
  return isCalendarEventId(id) ? id : null;
}
