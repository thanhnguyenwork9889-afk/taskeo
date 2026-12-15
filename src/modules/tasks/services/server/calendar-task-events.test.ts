import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CALENDAR_EVENT_ID_BYTES,
  calendarEventIdFromBytes,
  isCalendarEventId,
  type TaskCalendarEventBody,
} from "@/modules/tasks/services/calendar-task-event";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleCalendar: vi.fn(),
}));

vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { calendar: mocks.googleCalendar } }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import {
  CALENDAR_WRITE_TOTAL_TIMEOUT_MS,
  defaultDeps,
  deleteTaskCalendarEvent,
  patchTaskCalendarEvent,
  upsertTaskCalendarEvent,
  type CalendarTaskEventsClient,
  type CalendarTaskEventsDeps,
} from "./calendar-task-events";
import { GOOGLE_SCOPES } from "@/core/google/scopes";

const USER = "user-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events?access_token=leak";
const SECRET_TITLE = "Hợp đồng mật với khách hàng X";
const EXISTING_ID = "existingevent0123456789abc";
const TASK_ID = "task-42";
const LOG_MESSAGE = "[google/calendar] Không ghi được sự kiện hạn chót công việc";

const BODY: TaskCalendarEventBody = {
  summary: SECRET_TITLE,
  start: { date: "2026-12-31" },
  end: { date: "2027-01-01" },
  transparency: "transparent",
  extendedProperties: { private: { taskeoTaskId: TASK_ID } },
};

/** Byte cố định thay cho băm `(userId, taskId)` để id xác định D có thể dự đoán trong test. */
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
  const eventIdBytes = vi.fn<CalendarTaskEventsDeps["eventIdBytes"]>().mockReturnValue(FIXED_BYTES);
  const deps: CalendarTaskEventsDeps = { hasCalendarEventsScope, getCalendar, eventIdBytes, ...overrides };
  return { deps, hasCalendarEventsScope, getCalendar, eventIdBytes };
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
  expect(json).not.toContain(TASK_ID);
  expect(json).not.toContain(FIXED_ID ?? "unreachable");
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

  it("eventIdBytes trả đúng số byte, cho id sự kiện hợp lệ dài 26 ký tự", () => {
    const bytes = defaultDeps.eventIdBytes(USER, TASK_ID);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(CALENDAR_EVENT_ID_BYTES);
    const id = calendarEventIdFromBytes(bytes) ?? "";
    expect(id).toHaveLength(26);
    expect(isCalendarEventId(id)).toBe(true);
  });

  it("eventIdBytes xác định: cùng (user, task) → cùng id; khác task / khác user → khác id", () => {
    const idOf = (userId: string, taskId: string) => calendarEventIdFromBytes(defaultDeps.eventIdBytes(userId, taskId));
    const id = idOf(USER, TASK_ID);

    expect(idOf(USER, TASK_ID)).toBe(id);
    expect(idOf(USER, "task-43")).not.toBe(id);
    expect(idOf("user-2", TASK_ID)).not.toBe(id);
  });
});

describe("upsertTaskCalendarEvent", () => {
  const RESTORE_BODY = { ...BODY, status: "confirmed" };
  const patchParams = (eventId: string, requestBody: object) => ({
    calendarId: "primary",
    eventId,
    sendUpdates: "none",
    fields: "id,status",
    requestBody,
  });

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

  it("chưa có id → patch-khôi phục D (status confirmed) TRƯỚC, 404 → insert primary với id D, trả D", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(404));
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps, eventIdBytes } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(eventIdBytes).toHaveBeenCalledWith(USER, TASK_ID);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith(patchParams(FIXED_ID ?? "", RESTORE_BODY), {
      signal: expect.any(AbortSignal),
    });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(patch.mock.invocationCallOrder[0]).toBeLessThan(insert.mock.invocationCallOrder[0] ?? 0);
    const [params, options] = insert.mock.calls[0] ?? [];
    expect(params).toEqual({
      calendarId: "primary",
      sendUpdates: "none",
      fields: "id",
      requestBody: { ...BODY, id: FIXED_ID },
    });
    expect(params?.requestBody).not.toHaveProperty("status");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.signal?.aborted).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("chưa có id, patch-khôi phục D thành công → trả D, không insert", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: FIXED_ID, status: "confirmed" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["410", () => Promise.reject(fakeGaxiosError(410))],
    ["vẫn cancelled", () => Promise.resolve({ data: { id: FIXED_ID, status: "cancelled" } } as PatchResult)],
  ])("patch-khôi phục D trả %s → insert với id D", async (_label, restore) => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockImplementation(restore);
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]?.[0]?.requestBody?.id).toBe(FIXED_ID);
  });

  it("insert lần đầu tới Google nhưng quá hạn, bấm lại → patch-khôi phục cùng id, không insert id khác", async () => {
    vi.useFakeTimers();
    // Google giả có trạng thái: insert ghi sự kiện rồi không bao giờ trả lời (phản hồi quá hạn).
    const stored = new Map<string, string | null | undefined>();
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockImplementation(async ({ eventId, requestBody }) => {
      if (!eventId || !stored.has(eventId)) throw fakeGaxiosError(404);
      stored.set(eventId, requestBody?.status ?? stored.get(eventId));
      return { data: { id: eventId, status: stored.get(eventId) ?? "confirmed" } } as PatchResult;
    });
    insert.mockImplementation(({ requestBody }) => {
      stored.set(requestBody?.id ?? "", "confirmed");
      return neverResolves<InsertResult>();
    });
    // Nguồn byte thật (băm) để chứng minh id giống nhau giữa hai lần gọi độc lập.
    const { deps } = fakeDeps(calendar, { eventIdBytes: defaultDeps.eventIdBytes, totalTimeoutMs: 50 });

    const first = upsertTaskCalendarEvent(USER, null, BODY, deps);
    await vi.advanceTimersByTimeAsync(50);
    await expect(first).resolves.toEqual({ kind: "error" });
    expect(insert).toHaveBeenCalledTimes(1);
    const insertedId = insert.mock.calls[0]?.[0]?.requestBody?.id;
    expect(isCalendarEventId(insertedId ?? "")).toBe(true);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: insertedId,
    });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(stored.size).toBe(1);
    expect(patch.mock.calls.at(-1)?.[0]).toEqual(patchParams(insertedId ?? "", RESTORE_BODY));
  });

  it("insert 409 (đã tồn tại) → patch-khôi phục D thêm một lần → ok, không log", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch
      .mockRejectedValueOnce(fakeGaxiosError(404))
      .mockResolvedValueOnce({ data: { id: FIXED_ID, status: "confirmed" } } as PatchResult);
    insert.mockRejectedValue(fakeGaxiosError(409));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[1]?.[0]).toEqual(patchParams(FIXED_ID ?? "", RESTORE_BODY));
    expect(patch.mock.invocationCallOrder[1]).toBeGreaterThan(insert.mock.invocationCallOrder[0] ?? Infinity);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["404", () => Promise.reject(fakeGaxiosError(404))],
    ["vẫn cancelled", () => Promise.resolve({ data: { id: FIXED_ID, status: "cancelled" } } as PatchResult)],
  ])("insert 409 rồi patch-khôi phục lại vẫn %s → error, chỉ thử lại một lần, log an toàn", async (_label, restore) => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockImplementation(restore);
    insert.mockRejectedValue(fakeGaxiosError(409));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(patch).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenCalledTimes(1);
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "CalendarEventRestoreError" });
  });

  it("không mutate body đầu vào", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(404));
    insert.mockResolvedValue({ data: {} } as InsertResult);
    const { deps } = fakeDeps(calendar);
    const body = structuredClone(BODY);

    await expect(upsertTaskCalendarEvent(USER, null, body, deps)).resolves.toEqual({ kind: "ok", eventId: FIXED_ID });
    expect(body).toEqual(BODY);
  });

  it("có id cũ → patch thường (không status), không insert, trả id cũ", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "confirmed" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: EXISTING_ID,
    });
    expect(insert).not.toHaveBeenCalled();
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith(patchParams(EXISTING_ID, BODY), { signal: expect.any(AbortSignal) });
    expect(patch.mock.calls[0]?.[0]?.requestBody).not.toHaveProperty("status");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["404", () => Promise.reject(fakeGaxiosError(404))],
    ["410", () => Promise.reject(fakeGaxiosError(410))],
    ["cancelled", () => Promise.resolve({ data: { id: EXISTING_ID, status: "cancelled" } } as PatchResult)],
  ])("id cũ mất (%s) → chuyển sang D: patch-khôi phục D rồi insert D, không log", async (_label, gone) => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockImplementationOnce(gone).mockRejectedValueOnce(fakeGaxiosError(404));
    insert.mockResolvedValue({ data: { id: FIXED_ID } } as InsertResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: FIXED_ID,
    });
    expect(FIXED_ID).not.toBe(EXISTING_ID);
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[0]?.[0]).toEqual(patchParams(EXISTING_ID, BODY));
    expect(patch.mock.calls[1]?.[0]).toEqual(patchParams(FIXED_ID ?? "", RESTORE_BODY));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0]?.[0]?.requestBody?.id).toBe(FIXED_ID);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("id đã lưu chính là D → chỉ patch-khôi phục D một lần (không patch thường trước)", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: FIXED_ID, status: "confirmed" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, FIXED_ID, BODY, deps)).resolves.toEqual({
      kind: "ok",
      eventId: FIXED_ID,
    });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0]?.[0]).toEqual(patchParams(FIXED_ID ?? "", RESTORE_BODY));
    expect(insert).not.toHaveBeenCalled();
  });

  it("patch id cũ 500 → error, không patch-khôi phục / insert, log một dòng an toàn", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "GaxiosError", status: 500 });
  });

  it("patch-khôi phục D 500 → error, không insert", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(insert).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "GaxiosError", status: 500 });
  });

  it("insert 500 → error, log một dòng an toàn (không có title / token / id)", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(404));
    insert.mockRejectedValue(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(patch).toHaveBeenCalledTimes(1);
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
    const { calendar, insert, patch } = fakeCalendar();
    patch.mockRejectedValue(fakeGaxiosError(404));
    insert.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "not_connected" });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("nguồn byte cho id không hợp lệ → error, không gọi Google", async () => {
    const { calendar, insert, patch } = fakeCalendar();
    const { deps } = fakeDeps(calendar, { eventIdBytes: () => new Uint8Array(1) });

    await expect(upsertTaskCalendarEvent(USER, null, BODY, deps)).resolves.toEqual({ kind: "error" });
    expect(patch).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, op: "upsert", error: "CalendarEventIdError" });
  });

  it("mọi bước dùng chung MỘT hạn: patch ăn gần hết hạn, insert treo → error đúng hạn", async () => {
    vi.useFakeTimers();
    const { calendar, insert, patch } = fakeCalendar();
    patch
      .mockImplementationOnce(
        () =>
          new Promise<PatchResult>((_, reject) => {
            setTimeout(() => reject(fakeGaxiosError(404)), 40);
          }),
      )
      .mockRejectedValueOnce(fakeGaxiosError(404));
    insert.mockReturnValue(neverResolves<InsertResult>());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = upsertTaskCalendarEvent(USER, EXISTING_ID, BODY, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ kind: "error" });
    expect(patch).toHaveBeenCalledTimes(2);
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

  it("không gửi status (không khôi phục sự kiện người dùng đã xoá); cancelled → gone, không insert", async () => {
    const { calendar, patch, insert } = fakeCalendar();
    patch.mockResolvedValue({ data: { id: EXISTING_ID, status: "cancelled" } } as PatchResult);
    const { deps } = fakeDeps(calendar);

    await expect(patchTaskCalendarEvent(USER, EXISTING_ID, BODY, deps)).resolves.toEqual({ kind: "gone" });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0]?.[0]?.requestBody).not.toHaveProperty("status");
    expect(patch.mock.calls[0]?.[0]?.requestBody).toEqual(BODY);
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
