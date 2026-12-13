import { afterEach, describe, expect, it, vi } from "vitest";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { DriveFileItem } from "@/shared/types/types";
import {
  CREATE_DOC_TIMEOUT_CODE,
  CREATE_FILE_CLIENT_TIMEOUT_MS,
  CreateDocRequestError,
  buildCreateFileBody,
  fetchApiProjects,
  fetchApiSpaces,
  fileFromBody,
  postDriveFile,
  requestJson,
  shouldRetryCreateDocQuery,
} from "./create-doc-api";

const FILE: DriveFileItem = {
  id: "f1",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
  modifiedAt: "2026-11-27T08:00:00.000Z",
  spaceId: "s1",
  projectId: null,
  spaceName: "Marketing",
  projectName: null,
  shortcut: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function rejection(promise: Promise<unknown>): Promise<CreateDocRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CreateDocRequestError);
    return error as CreateDocRequestError;
  }
  throw new Error("expected rejection");
}

describe("CreateDocRequestError", () => {
  it("mang status, code và name riêng", () => {
    const error = new CreateDocRequestError("x", 403, DRIVE_NOT_CONNECTED_CODE);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CreateDocRequestError");
    expect(error.status).toBe(403);
    expect(error.code).toBe(DRIVE_NOT_CONNECTED_CODE);
  });
});

describe("buildCreateFileBody", () => {
  it("trim tên, giữ projectId có giá trị", () => {
    const values = { name: "  Kế hoạch  ", kind: "sheet" as const, spaceId: "s1", projectId: "p1" };
    expect(buildCreateFileBody(values)).toEqual({ name: "Kế hoạch", kind: "sheet", spaceId: "s1", projectId: "p1" });
  });

  it("bỏ projectId rỗng / chỉ khoảng trắng và không sửa input", () => {
    const values = { name: "A", kind: "doc" as const, spaceId: "s1", projectId: "  " };
    const body = buildCreateFileBody(values);
    expect(body).toEqual({ name: "A", kind: "doc", spaceId: "s1" });
    expect("projectId" in body).toBe(false);
    expect(values.projectId).toBe("  ");
  });

  it("tên chỉ khoảng trắng → chuỗi rỗng (server trả 400)", () => {
    expect(buildCreateFileBody({ name: "   ", kind: "slide", spaceId: "s1", projectId: "" }).name).toBe("");
  });
});

describe("fetchApiSpaces", () => {
  it("trả {id,name,description} từ data: Space[]", async () => {
    const fake = stubFetch(
      jsonResponse({
        data: [{ id: "s1", name: "Marketing", description: "Nhóm marketing", color: "#000", driveFolderId: null }],
        error: null,
      }),
    );
    await expect(fetchApiSpaces()).resolves.toEqual([{ id: "s1", name: "Marketing", description: "Nhóm marketing" }]);
    expect(fake.mock.calls[0][0]).toBe("/api/spaces");
  });

  // `description` có mặt vì hộp thoại tìm kiếm (T023) tìm cả theo mô tả và dùng lại đúng parser
  // này; một hàng thiếu / sai kiểu mô tả **không** được làm cả phản hồi thành sai hình dạng.
  it("description thiếu / null / sai kiểu → chuỗi rỗng, phản hồi vẫn hợp lệ", async () => {
    stubFetch(
      jsonResponse({
        data: [
          { id: "s1", name: "A" },
          { id: "s2", name: "B", description: null },
          { id: "s3", name: "C", description: 7 },
        ],
        error: null,
      }),
    );
    await expect(fetchApiSpaces()).resolves.toEqual([
      { id: "s1", name: "A", description: "" },
      { id: "s2", name: "B", description: "" },
      { id: "s3", name: "C", description: "" },
    ]);
  });

  it("401 → lỗi kèm status và message từ envelope", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Hết phiên" } }, 401));
    const error = await rejection(fetchApiSpaces());
    expect(error.status).toBe(401);
    expect(error.message).toBe("Hết phiên");
  });

  it("JSON hỏng / sai hình dạng → lỗi", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    expect((await rejection(fetchApiSpaces())).status).toBe(200);
    stubFetch(jsonResponse({ data: [{ id: 1, name: "x" }], error: null }));
    await rejection(fetchApiSpaces());
    stubFetch(jsonResponse({ data: { spaces: [] }, error: null }));
    await rejection(fetchApiSpaces());
  });
});

describe("fetchApiProjects", () => {
  it("encode spaceId và trả {id,name,description}", async () => {
    const fake = stubFetch(jsonResponse({ data: [{ id: "p1", spaceId: "s/1", name: "Ra mắt" }], error: null }));
    await expect(fetchApiProjects("s/1")).resolves.toEqual([{ id: "p1", name: "Ra mắt", description: "" }]);
    expect(fake.mock.calls[0][0]).toBe("/api/spaces/s%2F1/projects");
  });

  it("404 → lỗi 404; sai hình dạng → lỗi", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy" } }, 404));
    expect((await rejection(fetchApiProjects("s1"))).status).toBe(404);
    stubFetch(jsonResponse({ data: [null], error: null }));
    await rejection(fetchApiProjects("s1"));
  });
});

describe("postDriveFile", () => {
  const body = { name: "Kế hoạch", kind: "doc" as const, spaceId: "s1" };

  it("POST JSON tới /api/files và trả file khi 201", async () => {
    const fake = stubFetch(jsonResponse({ data: { file: FILE }, error: null }, 201));
    await expect(postDriveFile(body)).resolves.toEqual(FILE);
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe("/api/files");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it("url không phải Drive → null", async () => {
    stubFetch(jsonResponse({ data: { file: { ...FILE, url: "javascript:alert(1)" } }, error: null }, 201));
    expect((await postDriveFile(body)).url).toBeNull();
  });

  it("403 có code drive_not_connected", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Chưa kết nối", code: DRIVE_NOT_CONNECTED_CODE } }, 403));
    const error = await rejection(postDriveFile(body));
    expect(error.status).toBe(403);
    expect(error.code).toBe(DRIVE_NOT_CONNECTED_CODE);
  });

  it("502 không có message → câu mặc định", async () => {
    stubFetch(jsonResponse({ data: null, error: {} }, 502));
    const error = await rejection(postDriveFile(body));
    expect(error.status).toBe(502);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it("JSON hỏng hoặc sai hình dạng → lỗi", async () => {
    stubFetch(new Response("oops", { status: 201 }));
    await rejection(postDriveFile(body));
    stubFetch(jsonResponse({ data: { file: { ...FILE, kind: "pdf" } }, error: null }, 201));
    await rejection(postDriveFile(body));
    stubFetch(jsonResponse({ data: FILE, error: null }, 201));
    await rejection(postDriveFile(body));
  });
});

describe("postDriveFile timeout", () => {
  const body = { name: "Kế hoạch", kind: "doc" as const, spaceId: "s1" };

  /** fetch giả treo cho tới khi signal huỷ, rồi reject bằng lý do huỷ (như trình duyệt). */
  function stubHangingFetch() {
    const fake = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal("fetch", fake);
    return fake;
  }

  it("hạn mặc định lớn hơn ca xấu phía server (≈ 50 s, T036)", () => {
    expect(CREATE_FILE_CLIENT_TIMEOUT_MS).toBe(60_000);
  });

  it("truyền AbortSignal cho fetch", async () => {
    const fake = stubFetch(jsonResponse({ data: { file: FILE }, error: null }, 201));
    await postDriveFile(body);
    expect(fake.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("fetch treo quá hạn → CreateDocRequestError status 0, code timeout", async () => {
    stubHangingFetch();
    const error = await rejection(postDriveFile(body, { timeoutMs: 10 }));
    expect(error.status).toBe(0);
    expect(error.code).toBe(CREATE_DOC_TIMEOUT_CODE);
  });

  it("lỗi mạng khác không bị đổi thành timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(postDriveFile(body, { timeoutMs: 1_000 })).rejects.toBeInstanceOf(TypeError);
  });
});

describe("shouldRetryCreateDocQuery", () => {
  it("4xx không thử lại; 5xx / lỗi mạng thử lại 1 lần", () => {
    expect(shouldRetryCreateDocQuery(0, new CreateDocRequestError("x", 401))).toBe(false);
    expect(shouldRetryCreateDocQuery(0, new CreateDocRequestError("x", 404))).toBe(false);
    expect(shouldRetryCreateDocQuery(0, new CreateDocRequestError("x", 502))).toBe(true);
    expect(shouldRetryCreateDocQuery(0, new TypeError("network"))).toBe(true);
    expect(shouldRetryCreateDocQuery(1, new TypeError("network"))).toBe(false);
  });
});

describe("fileFromBody", () => {
  it("trả file khi đúng hình dạng, giữ cờ shortcut", () => {
    expect(fileFromBody({ data: { file: FILE } })).toEqual(FILE);
    expect(fileFromBody({ data: { file: { ...FILE, shortcut: true } } })?.shortcut).toBe(true);
  });

  it("thiếu shortcut → null", () => {
    const rest: Partial<DriveFileItem> = { ...FILE };
    delete rest.shortcut;
    expect(fileFromBody({ data: { file: rest } })).toBeNull();
  });

  it("shortcut không phải boolean → null", () => {
    expect(fileFromBody({ data: { file: { ...FILE, shortcut: "true" } } })).toBeNull();
    expect(fileFromBody({ data: { file: { ...FILE, shortcut: 1 } } })).toBeNull();
    expect(fileFromBody({ data: { file: { ...FILE, shortcut: null } } })).toBeNull();
  });

  it("url không phải Drive → null, không sửa body gốc", () => {
    const file = { ...FILE, url: "javascript:alert(1)" };
    expect(fileFromBody({ data: { file } })?.url).toBeNull();
    expect(file.url).toBe("javascript:alert(1)");
  });

  it("url không phải chuỗi / null → null", () => {
    expect(fileFromBody({ data: { file: { ...FILE, url: 42 } } })).toBeNull();
  });

  it("sai envelope → null", () => {
    expect(fileFromBody(null)).toBeNull();
    expect(fileFromBody({ data: FILE })).toBeNull();
    expect(fileFromBody({ data: { file: "x" } })).toBeNull();
  });
});

describe("requestJson", () => {
  it("gửi Accept JSON, trả giá trị đã parse", async () => {
    const fake = stubFetch(jsonResponse({ ok: 1 }));
    await expect(requestJson("/x", {}, (body) => body)).resolves.toEqual({ ok: 1 });
    expect(fake.mock.calls[0][1]?.headers).toMatchObject({ Accept: "application/json" });
  });

  it("parse trả null → lỗi phản hồi không hợp lệ kèm status", async () => {
    stubFetch(jsonResponse({ ok: 1 }));
    const error = await rejection(requestJson("/x", {}, () => null));
    expect(error.status).toBe(200);
  });

  it("mã không OK → lỗi từ envelope", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không có", code: "nope" } }, 404));
    const error = await rejection(requestJson("/x", {}, (body) => body));
    expect(error.status).toBe(404);
    expect(error.code).toBe("nope");
    expect(error.message).toBe("Không có");
  });
});
