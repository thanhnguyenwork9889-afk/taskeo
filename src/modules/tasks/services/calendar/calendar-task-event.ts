// Hàm thuần cho việc đẩy hạn chót công việc lên Google Calendar: dựng body sự kiện cả ngày, mã lỗi dùng chung
// giữa route và client, id sự kiện theo quy tắc Google.

import { addIsoDays } from "@/shared/utils/dates/calendar-window";
import type { ISODate, Task } from "@/shared/types";
import { NO_DUE_DATE_CODE, CALENDAR_EVENTS_NOT_CONNECTED_CODE } from "@/shared/constants/task-codes";
export { NO_DUE_DATE_CODE, CALENDAR_EVENTS_NOT_CONNECTED_CODE };

/** Phần công việc cần để dựng sự kiện; `dueDate` đã được kiểm khác `null` ở lớp gọi. */
interface TaskCalendarEventSource {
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

/** Mã hoá `bytes` thành id sự kiện base32hex chữ thường, không đệm. */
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
