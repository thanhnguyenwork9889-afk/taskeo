import { afterEach, describe, expect, it, vi } from "vitest";
import type { DriveFileItem } from "@/shared/types";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/google/drive-files";
import { ApiRequestError, driveFilesUrl, fetchDriveFiles, shouldRetryDriveFiles, unlinkDriveFile } from "../../../services/files/drive-files-api";

const FILE: DriveFileItem = {
  id: "f1",
  name: "Kế hoạch",
  kind: "doc",
  url: "https://docs.google.com/document/d/f1/edit",
  modifiedAt: "2026-11-27T08:00:00.000Z",
  spaceId: "s1",
  projectId: null,
  spaceName: "Cá nhân",
  projectName: null,
  shortcut: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

async function rejection(promise: Promise<unknown>): Promise<ApiRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiRequestError);
    return error as ApiRequestError;
  }
  throw new Error("expected rejection");
}

describe("driveFilesUrl", () => {
  it("thêm before ở cuối, bỏ qua before rỗng", () => {
    expect(driveFilesUrl({ limit: 10, before: "2026-12-01T03:00:00.000Z" })).toBe("/api/files?limit=10&before=2026-12-01T03%3A00%3A00.000Z");
    expect(driveFilesUrl({ before: "  " })).toBe("/api/files");
  });

  it("không tham số → /api/files", () => {
    expect(driveFilesUrl({})).toBe("/api/files");
  });

  it("giữ thứ tự cố định spaceId, projectId, kind, limit bất kể thứ tự truyền vào", () => {
    expect(driveFilesUrl({ limit: 4, kind: "sheet", projectId: "p1" })).toBe("/api/files?projectId=p1&kind=sheet&limit=4");
    expect(driveFilesUrl({ kind: "doc", spaceId: "s1" })).toBe("/api/files?spaceId=s1&kind=doc");
  });

  it("bỏ tham số rỗng / khoảng trắng / undefined", () => {
    expect(driveFilesUrl({ spaceId: "", projectId: "   ", kind: undefined, limit: undefined })).toBe("/api/files");
  });

  it("thoát ký tự đặc biệt trong id", () => {
    expect(driveFilesUrl({ spaceId: "a&b=c" })).toBe("/api/files?spaceId=a%26b%3Dc");
  });
});

describe("fetchDriveFiles", () => {
  it("200 → trả danh sách file, gọi đúng URL và truyền signal", async () => {
    const fake = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ data: { files: [FILE] }, error: null }),
    );
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    await expect(fetchDriveFiles({ spaceId: "s1", limit: 4 }, controller.signal)).resolves.toEqual([FILE]);
    expect(fake).toHaveBeenCalledWith("/api/files?spaceId=s1&limit=4", expect.anything());
    // Signal gửi đi gộp thêm hạn chờ, nên kiểm quan hệ abort thay vì đúng object.
    const sent = fake.mock.calls[0][1]?.signal;
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
  });

  it("giữ lối tắt (shortcut: true)", async () => {
    const shortcut = { ...FILE, id: "s9", shortcut: true };
    stubFetch(jsonResponse({ data: { files: [shortcut] }, error: null }));
    await expect(fetchDriveFiles({})).resolves.toEqual([shortcut]);
  });

  it("url không phải Drive → url null, vẫn giữ file (bản sao, không sửa body)", async () => {
    const unsafe = { ...FILE, url: "https://evil.example/x" };
    stubFetch(jsonResponse({ data: { files: [unsafe] }, error: null }));
    await expect(fetchDriveFiles({})).resolves.toEqual([{ ...FILE, url: null }]);
  });

  it("200 với danh sách rỗng → []", async () => {
    stubFetch(jsonResponse({ data: { files: [] }, error: null }));
    await expect(fetchDriveFiles({})).resolves.toEqual([]);
  });

  it("403 kèm code drive_not_connected → ApiRequestError mang status, code, message", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Chưa kết nối Drive", code: DRIVE_NOT_CONNECTED_CODE } }, 403));
    const error = await rejection(fetchDriveFiles({}));
    expect(error.status).toBe(403);
    expect(error.code).toBe(DRIVE_NOT_CONNECTED_CODE);
    expect(error.message).toBe("Chưa kết nối Drive");
  });

  it("502 không có code → ApiRequestError status 502, code undefined", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Google lỗi" } }, 502));
    const error = await rejection(fetchDriveFiles({}));
    expect(error.status).toBe(502);
    expect(error.code).toBeUndefined();
  });

  it("lỗi với body không phải JSON → ApiRequestError giữ status, có thông điệp mặc định", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));
    const error = await rejection(fetchDriveFiles({}));
    expect(error.status).toBe(502);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it("200 nhưng JSON hỏng → ApiRequestError", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    const error = await rejection(fetchDriveFiles({}));
    expect(error.status).toBe(200);
  });

  it.each([
    ["data null", { data: null, error: null }],
    ["files không phải mảng", { data: { files: "x" }, error: null }],
    ["file thiếu id", { data: { files: [{ ...FILE, id: undefined }] }, error: null }],
    ["kind lạ", { data: { files: [{ ...FILE, kind: "pdf" }] }, error: null }],
    ["file thiếu shortcut", { data: { files: [{ ...FILE, shortcut: undefined }] }, error: null }],
    ["shortcut không phải boolean", { data: { files: [{ ...FILE, shortcut: "true" }] }, error: null }],
    ["không phải object", ["x"]],
  ])("200 sai hình dạng (%s) → ApiRequestError", async (_label, body) => {
    stubFetch(jsonResponse(body));
    await rejection(fetchDriveFiles({}));
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ, không đổi thành ApiRequestError", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    stubFetch(response);
    const error = await fetchDriveFiles({}, controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(ApiRequestError);
    expect(error).toBe(controller.signal.reason);
  });

  it("bị huỷ khi đọc body của phản hồi lỗi → cũng ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 502 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort(new DOMException("stop", "AbortError"));
      throw new DOMException("stop", "AbortError");
    });
    stubFetch(response);
    const error = await fetchDriveFiles({}, controller.signal).catch((reason: unknown) => reason);
    expect(error).toBe(controller.signal.reason);
    expect(error).toMatchObject({ name: "AbortError" });
  });

  it("code không phải chuỗi → bỏ qua", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "x", code: 42 } }, 400));
    const error = await rejection(fetchDriveFiles({}));
    expect(error.code).toBeUndefined();
  });
});

describe("shouldRetryDriveFiles", () => {
  it.each([400, 401, 403, 404, 499, 500, 502, 503])("không retry ApiRequestError %i (server đã có hạn riêng)", (status) => {
    expect(shouldRetryDriveFiles(0, new ApiRequestError("x", status))).toBe(false);
  });

  it("lỗi mạng (không phải ApiRequestError) retry tối đa 1 lần", () => {
    const error = new TypeError("Failed to fetch");
    expect(shouldRetryDriveFiles(0, error)).toBe(true);
    expect(shouldRetryDriveFiles(1, error)).toBe(false);
  });
});

describe("unlinkDriveFile", () => {
  it("200 → { id }, gọi DELETE /api/files/<id> với id đã mã hoá", async () => {
    const fake = stubFetch(jsonResponse({ data: { id: "a/b c" }, error: null }));
    await expect(unlinkDriveFile("a/b c")).resolves.toEqual({ id: "a/b c" });
    expect(fake).toHaveBeenCalledWith("/api/files/a%2Fb%20c", expect.objectContaining({ method: "DELETE" }));
  });

  it("id thường → URL không đổi", async () => {
    const fake = stubFetch(jsonResponse({ data: { id: "s9" }, error: null }));
    await unlinkDriveFile("s9");
    expect(fake).toHaveBeenCalledWith("/api/files/s9", expect.objectContaining({ method: "DELETE" }));
  });

  it("403 drive_not_connected → ApiRequestError mang status, code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Chưa kết nối Drive", code: DRIVE_NOT_CONNECTED_CODE } }, 403));
    const error = await rejection(unlinkDriveFile("s9"));
    expect(error.status).toBe(403);
    expect(error.code).toBe(DRIVE_NOT_CONNECTED_CODE);
  });

  it("404 → ApiRequestError status 404", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy", code: "not_found" } }, 404));
    const error = await rejection(unlinkDriveFile("s9"));
    expect(error.status).toBe(404);
    expect(error.code).toBe("not_found");
  });

  it("lỗi với body không phải JSON → ApiRequestError giữ status", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));
    const error = await rejection(unlinkDriveFile("s9"));
    expect(error.status).toBe(502);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it.each([
    ["JSON hỏng", new Response("{not json", { status: 200 })],
    ["data null", jsonResponse({ data: null, error: null })],
    ["id không phải chuỗi", jsonResponse({ data: { id: 9 }, error: null })],
    ["id rỗng", jsonResponse({ data: { id: "  " }, error: null })],
    ["thiếu data", jsonResponse({ ok: true })],
  ])("200 sai hình dạng (%s) → ApiRequestError", async (_label, response) => {
    stubFetch(response);
    await rejection(unlinkDriveFile("s9"));
  });
});
