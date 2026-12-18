// T066 P4b: route GHI có gọi Google chạy trong hạn tổng của đúng route và KHÔNG theo `request.signal`.
// Dùng `deadline.ts` thật; service giả đứng vào chỗ lời gọi Google.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { remainingGoogleDeadlineMs, runWithDeadline, type DeadlineOutcome, type GooglePhase } from "@/core/google/deadline";
import { GOOGLE_ROUTE_DEADLINE_MS, type GoogleRouteKey } from "@/shared/constants/timeouts";

const mocks = vi.hoisted(() => ({
  google: vi.fn<() => Promise<void>>(),
  database: vi.fn<() => void>(),
}));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: async () => ({ ok: true, userId: "user_1" }) }));
vi.mock("@/modules/docs/server", () => {
  const callGoogle = <T>(value: T) => async (...args: unknown[]) => {
    // Service nhận `GooglePhase` (tham số hàm) thì chỉ phần Google nằm trong hạn; không thì cả service.
    const phase = args.find((arg) => typeof arg === "function") as GooglePhase | undefined;
    await (phase ? phase(mocks.google) : mocks.google());
    return value;
  };
  return { attachFile: callGoogle({ ok: true, file: {} }), unlinkFile: callGoogle({ ok: true }) };
});
vi.mock("@/modules/tasks/server", () => {
  const callGoogle = <T>(value: T) => async (...args: unknown[]) => {
    // Service nhận `GooglePhase` (tham số hàm) thì chỉ phần Google nằm trong hạn; không thì cả service.
    const phase = args.find((arg) => typeof arg === "function") as GooglePhase | undefined;
    await (phase ? phase(mocks.google) : mocks.google());
    return value;
  };
  return {
    attachTaskFile: callGoogle({ ok: true, file: {} }),
    enableTaskCalendar: callGoogle({ ok: true, task: {} }),
    disableTaskCalendar: callGoogle({ ok: true, task: {} }),
    updateTask: async () => {
      mocks.database();
      return { ok: true, task: {} };
    },
    syncTaskCalendarAfterUpdate: callGoogle({}),
    deleteTaskWithCalendarEvent: callGoogle(true),
  };
});
vi.mock("@/modules/spaces/server", () => {
  const callGoogle = <T>(value: T) => async (...args: unknown[]) => {
    // Service nhận `GooglePhase` (tham số hàm) thì chỉ phần Google nằm trong hạn; không thì cả service.
    const phase = args.find((arg) => typeof arg === "function") as GooglePhase | undefined;
    await (phase ? phase(mocks.google) : mocks.google());
    return value;
  };
  return {
    MAX_SPACES: 50,
    createSpace: callGoogle({ ok: true, space: {} }),
    updateSpace: callGoogle({}),
    deleteSpaceWithCalendarEvents: callGoogle(true),
  };
});
vi.mock("@/modules/projects/server", () => {
  const callGoogle = <T>(value: T) => async (...args: unknown[]) => {
    // Service nhận `GooglePhase` (tham số hàm) thì chỉ phần Google nằm trong hạn; không thì cả service.
    const phase = args.find((arg) => typeof arg === "function") as GooglePhase | undefined;
    await (phase ? phase(mocks.google) : mocks.google());
    return value;
  };
  return {
    MAX_PROJECTS_PER_SPACE: 200,
    createProject: callGoogle({ ok: true, project: {} }),
    updateProject: callGoogle({ ok: true, project: {} }),
    deleteProject: callGoogle(true),
  };
});

import { POST as attachFile } from "./files/attach/route";
import { DELETE as unlinkFile } from "./files/[id]/route";
import { DELETE as deleteProject } from "./projects/[id]/route";
import { PATCH as patchProject } from "./projects/[id]/route";
import { POST as createProject } from "./spaces/[id]/projects/route";
import { DELETE as deleteSpace, PATCH as patchSpace } from "./spaces/[id]/route";
import { POST as createSpace } from "./spaces/route";
import { DELETE as disableCalendar, PUT as enableCalendar } from "./tasks/[id]/calendar/route";
import { POST as attachTaskFile } from "./tasks/[id]/files/route";
import { DELETE as deleteTask, PATCH as patchTask } from "./tasks/[id]/route";

const ID = "id_1";
const DRIVE_FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";
/** Dài hơn mọi hạn route để thứ cắt lời gọi là hạn tổng, không phải hạn của bước. */
const STEP_TIMEOUT_MS = 60_000;

const context = (id: string = ID) => ({ params: Promise.resolve({ id }) });

function request(method: string, signal: AbortSignal | undefined, body?: unknown): Request {
  return new Request("http://localhost/api", {
    method,
    signal,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

type Call = (signal?: AbortSignal) => Promise<Response>;

const ROUTES: ReadonlyArray<readonly [GoogleRouteKey, Call]> = [
  [
    "POST /api/files/attach",
    (signal) => attachFile(request("POST", signal, { driveFileId: DRIVE_FILE_ID, spaceId: ID })),
  ],
  ["DELETE /api/files/[id]", (signal) => unlinkFile(request("DELETE", signal), context(DRIVE_FILE_ID))],
  [
    "POST /api/tasks/[id]/files",
    (signal) => attachTaskFile(request("POST", signal, { driveFileId: DRIVE_FILE_ID }), context()),
  ],
  ["PUT /api/tasks/[id]/calendar", (signal) => enableCalendar(request("PUT", signal), context())],
  ["DELETE /api/tasks/[id]/calendar", (signal) => disableCalendar(request("DELETE", signal), context())],
  ["PATCH /api/tasks/[id]", (signal) => patchTask(request("PATCH", signal, { title: "A" }), context())],
  ["DELETE /api/tasks/[id]", (signal) => deleteTask(request("DELETE", signal), context())],
  ["POST /api/spaces", (signal) => createSpace(request("POST", signal, { name: "A" }))],
  ["PATCH /api/spaces/[id]", (signal) => patchSpace(request("PATCH", signal, { name: "A" }), context())],
  ["DELETE /api/spaces/[id]", (signal) => deleteSpace(request("DELETE", signal), context())],
  [
    "POST /api/spaces/[id]/projects",
    (signal) => createProject(request("POST", signal, { name: "A" }), context()),
  ],
  ["PATCH /api/projects/[id]", (signal) => patchProject(request("PATCH", signal, { name: "A" }), context())],
];

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(ROUTES)("%s — hạn tổng Google", (key, call) => {
  it("lời gọi Google treo bị cắt đúng hạn của route, không còn lời gọi mới sau đó", async () => {
    vi.useFakeTimers();
    const started = Promise.withResolvers<void>();
    const outcomes: DeadlineOutcome<unknown>[] = [];
    const lateWork = vi.fn(async () => undefined);
    mocks.google.mockImplementation(async () => {
      const hanging = runWithDeadline(() => new Promise<never>(() => undefined), STEP_TIMEOUT_MS, "quá hạn");
      started.resolve();
      outcomes.push(await hanging);
      outcomes.push(await runWithDeadline(lateWork, STEP_TIMEOUT_MS, "quá hạn"));
    });

    const response = call();
    await started.promise;
    await vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_DEADLINE_MS[key] - 1);
    expect(outcomes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await response;

    expect(outcomes).toEqual([
      { ok: false, error: expect.objectContaining({ name: "TimeoutError" }) },
      { ok: false, error: expect.objectContaining({ name: "TimeoutError" }) },
    ]);
    expect(lateWork).not.toHaveBeenCalled();
  });

  it("client bỏ request giữa chừng: lời gọi đang chạy không bị huỷ, lời gọi sau vẫn chạy", async () => {
    const client = new AbortController();
    const outcomes: DeadlineOutcome<boolean>[] = [];
    mocks.google.mockImplementation(async () => {
      outcomes.push(
        await runWithDeadline(
          async (signal) => {
            client.abort();
            return signal.aborted;
          },
          STEP_TIMEOUT_MS,
          "quá hạn",
        ),
      );
      outcomes.push(await runWithDeadline(async (signal) => signal.aborted, STEP_TIMEOUT_MS, "quá hạn"));
    });

    const response = await call(client.signal);

    expect(response.ok).toBe(true);
    expect(client.signal.aborted).toBe(true);
    expect(outcomes).toEqual([
      { ok: true, value: false },
      { ok: true, value: false },
    ]);
  });
});

describe("phần không nằm trong hạn tổng", () => {
  it("PATCH /api/tasks/[id]: ghi DB chạy ngoài hạn, chỉ đồng bộ lịch chịu hạn", async () => {
    const seen: Array<number | undefined> = [];
    mocks.database.mockImplementation(() => {
      seen.push(remainingGoogleDeadlineMs());
    });
    mocks.google.mockImplementation(async () => {
      seen.push(remainingGoogleDeadlineMs());
    });

    await patchTask(request("PATCH", undefined, { title: "A" }), context());

    expect(seen).toEqual([undefined, expect.any(Number)]);
  });

  it("DELETE /api/projects/[id]: không đặt hạn (dọn Drive chạy sau response)", async () => {
    const seen: Array<number | undefined> = [];
    mocks.google.mockImplementation(async () => {
      seen.push(remainingGoogleDeadlineMs());
    });

    await deleteProject(request("DELETE", undefined), context());

    expect(seen).toEqual([undefined]);
  });
});
