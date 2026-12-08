import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CALENDAR_EVENT_ID_BYTES,
  calendarEventIdFromBytes,
  isCalendarEventId,
  type TaskCalendarEventBody,
} from "@/domain/calendar-task-event";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleCalendar: vi.fn(),
}));

vi.mock("./granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { calendar: mocks.googleCalendar } }));
vi.mock("./client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import {
  CALENDAR_WRITE_TOTAL_TIMEOUT_MS,
  defaultDeps,
  deleteTaskCalendarEvent,
  patchTaskCalendarEvent,
  upsertTaskCalendarEvent,
  type CalendarTaskEventsClient,
  type CalendarTaskEventsDeps,
} from "./calendar-task-events";
import { GOOGLE_SCOPES } from "./scopes";

const USER = "user-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events?access_token=leak";
const SECRET_TITLE = "Hợp đồng mật với khách hàng X";
const EXISTING_ID = "existingevent0123456789abc";
const LOG_MESSAGE = "[google/calendar] Không ghi được sự kiện hạn chót công việc";

const BODY: TaskCalendarEventBody = {
  summary: SECRET_TITLE,
  start: { date: "2026-12-31" },
  end: { date: "2027-01-01" },
  transparency: "transparent",
  extendedProperties: { private: { taskeoTaskId: "task-42" } },
};

/** Byte cố định để id tự sinh có thể dự đoán (và khác nhau giữa các lần gọi). */
const FIXED_BYTES = Uint8Array.from({ length: CALENDAR_EVENT_ID_BYTES }, (_, i) => i * 7);
const FIXED_ID = calendarEventIdFromBytes(FIXED_BYTES);

type Events = CalendarTaskEventsClient["events"];
type InsertResult = Awaited<ReturnType<Events["insert"]>>;
type PatchResult = Awaited<ReturnType<Events["patch"]>>;

function fakeCalendar() {
  const insert = vi.fn<Events["insert"]>();
  const patch = vi.fn<Events["patch"]>();
  const del = vi.fn<Events["delete"]>();
  const calendar: CalendarTaskEventsClient = { events: { insert, patch, delete: del } };
  return { calendar, insert, patch, del };
}

function fakeDeps(calendar: CalendarTaskEventsClient, overrides: Partial<CalendarTaskEventsDeps> = {}) {
  const hasCalendarEventsScope = vi.fn<CalendarTaskEventsDeps["hasCalendarEventsScope"]>().mockResolvedValue(true);
  const getCalendar = vi.fn<CalendarTaskEventsDeps["getCalendar"]>().mockResolvedValue(calendar);
  const randomEventIdBytes = vi.fn<CalendarTaskEventsDeps["randomEventIdBytes"]>().mockReturnValue(FIXED_BYTES);
  const deps: CalendarTaskEventsDeps = { hasCalendarEventsScope, getCalendar, randomEventIdBytes, ...overrides };
  return { deps, hasCalendarEventsScope, getCalendar, randomEventIdBytes };
}

function namedError(name: string): Error {
  const error = new Error(`chi tiết nội bộ ${SECRET_TOKEN}`);
  error.name = name;
  return error;
}

function fakeGaxiosError(status: number) {
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL} ${SECRET_TITLE}`);
  return Object.assign(error, {
    status,
    [Symbol.for("gaxios-gaxios-error")]: true,
    config: {
      url: SECRET_URL,
      headers: { Authorization: `Bearer ${SECRET_TOKEN}` },
      data: { summary: SECRET_TITLE },
    },
    response: { status, data: { error: { message: SECRET_TOKEN } } },
  });
}

function fakeRevokedError() {
  const error = new Error(`invalid_grant ${SECRET_TOKEN}`);
  return Object.assign(error, {
    name: "GaxiosError",
    status: 400,
    [Symbol.for("gaxios-gaxios-error")]: true,
    config: { url: "https://oauth2.googleapis.com/token", data: `refresh_token=${SECRET_TOKEN}` },
    response: {
      status: 400,
      data: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    },
  });
}

function neverResolves<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.hasGoogleScope.mockReset();
  mocks.getGoogleAuth.mockReset();
  mocks.googleCalendar.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Đúng một dòng log, chỉ `{ userId, op, error, status? }`, không có title / token / URL. */
function expectSafeSingleLog(expected: Record<string, unknown>) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(LOG_MESSAGE);
  expect(fields).toEqual(expected);
  const json = JSON.stringify(errorSpy.mock.calls);
  expect(json).not.toContain(SECRET_TITLE);
  expect(json).not.toContain(SECRET_TOKEN);
  expect(json).not.toContain("chi tiết nội bộ");
  expect(json).not.toContain("googleapis.com");
  expect(json).not.toContain("Bearer");
  expect(json).not.toContain("summary");
  expect(json).not.toContain("task-42");
}

describe("fixture", () => {
  it("FIXED_ID là id sự kiện hợp lệ", () => {
    expect(FIXED_ID).not.toBeNull();
    expect(isCalendarEventId(FIXED_ID ?? "")).toBe(true);
  });
});

describe("defaultDeps", () => {
  it("kiểm scope calendar.events (không phải readonly), không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(upsertTaskCalendarEvent(USER, null, BODY)).resolves.toEqual({ kind: "not_connected" });
    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY)).resolves.toEqual({ kind: "not_connected" });
    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID)).resolves.toEqual({ kind: "not_connected" });

    expect(mocks.hasGoogleScope).toHaveBeenCalledTimes(3);
    for (const call of mocks.hasGoogleScope.mock.calls) {
      expect(call).toEqual([USER, GOOGLE_SCOPES.calendarEvents]);
    }
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleCalendar).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("getCalendar tạo client v3 với auth của user, retry: false", async () => {
    const auth = { kind: "auth" };
    mocks.getGoogleAuth.mockResolvedValue(auth);
    const client = { events: {} };
    mocks.googleCalendar.mockReturnValue(client);

    await expect(defaultDeps.getCalendar(USER)).resolves.toBe(client);
    expect(mocks.getGoogleAuth).toHaveBeenCalledWith(USER);
    expect(mocks.googleCalendar).toHaveBeenCalledWith(
      expect.objectContaining({ version: "v3", auth, retry: false, timeout: expect.any(Number) }),
    );
  });

  it("randomEventIdBytes trả đúng số byte cho id", () => {
    const bytes = defaultDeps.randomEventIdBytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(CALENDAR_EVENT_ID_BYTES);
    expect(isCalendarEventId(calendarEventIdFromBytes(bytes) ?? "")).toBe(true);
  });
});

describe("upsertTaskCalendarEvent", () => {
  it("chưa có calendar.events → not_connected, không gọi getCalendar / Google, không log", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    const { deps, hasCalendarEventsScope, getCalendar } = fakeDeps(calendar);
    hasCalendarEventsScope.mockResolvedValue(false);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(hasCalendarEventsScope).toHaveBeenCalledWith(USER);
    expect(getCalendar).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("chưa có id → insert lịch primary đúng body + id tự sinh, trả id đó", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps, randomEventIdBytes } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(randomEventIdBytes).toHaveBeenCalledTimes(1);
    expect(patch).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledTimes(1);
    const [params, options] = insert.mock.calls[0] ?? [];
    expect(params).toEqual({
      calendarId: "primary",
      sendUpdates: "none",
      fields: "id",
      requestBody: { ...BODY, id: FIXED_ID },
    });
    expect(isCalendarEventId(params?.requestBody?.id ?? "")).toBe(true);
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.signal?.aborted).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("không mutate body đầu vào", async () => {
    const { calendar, insert } = fakeCalendar();
    insert.mockResolvedValue({ data: {} } as InsertResult);
    const { deps } = fakeDeps(calendar);
    const body = structuredClone(BODY);

    await upsertTaskCalendarEvent(USER, null, body, deps);
    expect(body).toEqual(BODY);
  });

  it("có id cũ → patch đúng tham số, không insert, trả id cũ", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "confirmed" } } as PatchResult);
    const { deps, randomEventIdBytes } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: EXISTING_ID,
    });
    expect(insert).not.toHaveBeenCalled();
    expect(randomEventIdBytes).not.toHaveBeenCalled();
    expect(patch).toHaveBeenCalledWith(
      { calendarId: "primary", eventId: EXISTING_ID, sendUpdates: "none", fields: "id,status", requestBody: BODY },
      { signal: expect.any(AbortSignal) },
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([404, 410])("patch trả %i → insert với id mới, trả id mới, không log", async (status) => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(status));
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: FIXED_ID,
    });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]?.[0]?.requestBody?.id).toBe(FIXED_ID);
    expect(FIXED_ID).not.toBe(EXISTING_ID);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("patch trả status cancelled → insert với id mới", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "cancelled" } } as PatchResult);
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: FIXED_ID,
    });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("insert trả 409 (id đã tồn tại) → ok với id đó, không log", async () => {
    const { calendar, insert } = fakeCalendar();
    insert.mockRejectedValue(fakeGaxiosError(409));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("patch 500 → error, không insert, log một dòng an toàn", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(insert).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "GaxiosError", status: 500 });
  });

  it("insert 500 → error, log một dòng an toàn (không có title / token)", async () => {
    const { calendar, insert } = fakeCalendar();
    insert.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "GaxiosError", status: 500 });
  });

  it("getCalendar ném GoogleNotConnectedError → not_connected, không log", async () => {
    const { calendar, insert } = fakeCalendar();
    const { deps, getCalendar } = fakeDeps(calendar);
    getCalendar.mockRejectedValue(namedError("GoogleNotConnectedError"));

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(insert).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("token bị thu hồi (400 invalid_grant) → not_connected, không log", async () => {
    const { calendar, insert } = fakeCalendar();
    insert.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("nguồn ngẫu nhiên cho id không hợp lệ → error, không insert", async () => {
    const { calendar, insert } = fakeCalendar();
    const { deps } = fakeDeps(calendar, { randomEventIdBytes: () => new Uint8Array(1) });

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(insert).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "CalendarEventIdError" });
  });

  it("patch + insert dùng chung MỘT hạn: patch ăn gần hết hạn, insert treo → error đúng hạn", async () => {
    vi.useFakeTimers();
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockImplementation(
      () =>
        new Promise<PatchResult>((_, reject) => {
          setTimeout(() => reject(fakeGaxiosError(404)), 40);
        }),
    );
    insert.mockReturnValue(neverResolves<InsertResult>());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ kind: "error" });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "TimeoutError" });
  });

  it("hạn tổng mặc định là 10 s", () => {
    expect(CALENDAR_WRITE_TOTAL_TIMEOUT_MS).toBe(10_000);
  });
});

describe("patchTaskCalendarEvent", () => {
  it("chưa có scope → not_connected, không gọi Google", async () => {
    const { calendar, patch } = fakeCalendar();
    const { deps, hasCalendarEventsScope, getCalendar } = fakeDeps(calendar);
    hasCalendarEventsScope.mockResolvedValue(false);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(getCalendar).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it("patch thành công → ok, đúng tham số, không insert", async () => {
    const { calendar, patch, insert } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "confirmed" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "ok" });
    expect(patch).toHaveBeenCalledWith(
      { calendarId: "primary", eventId: EXISTING_ID, sendUpdates: "none", fields: "id,status", requestBody: BODY },
      { signal: expect.any(AbortSignal) },
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([404, 410])("patch %i → gone, không log", async (status) => {
    const { calendar, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "gone" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("patch trả cancelled → gone", async () => {
    const { calendar, patch, insert } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "cancelled" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "gone" });
    expect(insert).not.toHaveBeenCalled();
  });

  it("patch 500 → error, log một dòng op patch", async () => {
    const { calendar, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "error" });
    expectSafeSingleLog({ userId: USER, op: "patch", error: "GaxiosError", status: 500 });
  });

  it("token bị thu hồi → not_connected, không log", async () => {
    const { calendar, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("quá hạn (hạn nhỏ) → error, signal bị huỷ, log TimeoutError", async () => {
    vi.useFakeTimers();
    const { calendar, patch } = fakeCalendar();
    patch.mockReturnValue(neverResolves<PatchResult>());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ kind: "error" });
    expect(patch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, op: "patch", error: "TimeoutError" });
  });
});

describe("deleteTaskCalendarEvent", () => {
  it("chưa có scope → not_connected, không gọi Google", async () => {
    const { calendar, del } = fakeCalendar();
    const { deps, hasCalendarEventsScope, getCalendar } = fakeDeps(calendar);
    hasCalendarEventsScope.mockResolvedValue(false);

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(getCalendar).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it("xoá thành công → ok, đúng tham số lịch primary", async () => {
    const { calendar, del } = fakeCalendar();
    del.mockResolvedValue({ data: undefined });
    const { deps } = fakeDeps(calendar);

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "ok" });
    expect(del).toHaveBeenCalledWith(
      { calendarId: "primary", eventId: EXISTING_ID, sendUpdates: "none" },
      { signal: expect.any(AbortSignal) },
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([404, 410])("delete %i → gone, không log", async (status) => {
    const { calendar, del } = fakeCalendar();
    del.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(calendar);

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "gone" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("GoogleNotConnectedError → not_connected, không log", async () => {
    const { calendar } = fakeCalendar();
    const { deps, getCalendar } = fakeDeps(calendar);
    getCalendar.mockRejectedValue(namedError("GoogleNotConnectedError"));

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("token bị thu hồi → not_connected, không log", async () => {
    const { calendar, del } = fakeCalendar();
    del.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("delete 500 → error, log một dòng op delete", async () => {
    const { calendar, del } = fakeCalendar();
    del.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "error" });
    expectSafeSingleLog({ userId: USER, op: "delete", error: "GaxiosError", status: 500 });
  });

  it("hasCalendarEventsScope ném → error, log an toàn, không gọi getCalendar", async () => {
    const { calendar } = fakeCalendar();
    const { deps, hasCalendarEventsScope, getCalendar } = fakeDeps(calendar);
    hasCalendarEventsScope.mockRejectedValue(namedError("PrismaClientKnownRequestError"));

    await expect(deleteTaskCalendarEvent(USER, EXISTING_ID, deps)).resolves.toEqual({ kind: "error" });
    expect(getCalendar).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "delete", error: "PrismaClientKnownRequestError" });
  });

  it("quá hạn (hạn nhỏ) → error, log TimeoutError", async () => {
    vi.useFakeTimers();
    const { calendar, del } = fakeCalendar();
    del.mockReturnValue(neverResolves());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = deleteTaskCalendarEvent(USER, EXISTING_ID, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ kind: "error" });
    expect(del.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expectSafeSingleLog({ userId: USER, op: "delete", error: "TimeoutError" });
  });
});
