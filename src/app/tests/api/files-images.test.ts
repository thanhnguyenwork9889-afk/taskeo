import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMAGE_READ_RATE_LIMIT, IMAGE_UPLOAD_RATE_LIMIT } from "@/shared/constants/limits";
import { DESCRIPTION_IMAGE_MAX_BYTES } from "@/shared/utils/google/description-images";

const mocks = vi.hoisted(() => ({ getApiUserId: vi.fn(), upload: vi.fn(), read: vi.fn() }));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/modules/docs/server", () => ({ uploadDescriptionImage: mocks.upload, readDescriptionImage: mocks.read }));

import { POST } from "../../api/files/images/route";
import { GET } from "../../api/files/images/[id]/route";

const FILE_ID = "1AbCdEfGhIjKlMnOp";
const BYTES = new Uint8Array([1, 2, 3]);
let user = 0;

function post(query = "?taskId=t-1", { body = BYTES as BodyInit, headers = {} }: { body?: BodyInit; headers?: Record<string, string> } = {}) {
  return POST(new Request(`http://localhost/api/files/images${query}`, {
    method: "POST",
    headers: { "content-type": "image/png", ...headers },
    body,
    duplex: "half",
  } as RequestInit));
}

const get = (id = FILE_ID) => GET(new Request(`http://localhost/api/files/images/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  // Mỗi test một người dùng để bộ đếm tần suất mức module không cộng dồn.
  user += 1;
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: `user-${user}` });
  mocks.upload.mockResolvedValue({ ok: true, id: FILE_ID });
});

describe("POST /api/files/images", () => {
  it("201 kèm đường dẫn ảnh; tên file lấy từ header đã encode", async () => {
    const response = await post("?projectId=pj-1", { headers: { "x-file-name": encodeURIComponent("Ảnh 1.png") } });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ data: { src: `/api/files/images/${FILE_ID}` }, error: null });
    expect(mocks.upload).toHaveBeenCalledWith(`user-${user}`, { owner: { projectId: "pj-1" }, name: "Ảnh 1.png", bytes: BYTES });
  });

  it("tên encode hỏng → coi như không có tên", async () => {
    await post(undefined, { headers: { "x-file-name": "%E0%A4%A" } });
    expect(mocks.upload.mock.calls[0][1].name).toBe("");
  });

  it.each(["", "?taskId=a&projectId=b", "?taskId=", "?taskId=a&taskId=b"])("400 khi chủ của ảnh không rõ: %s", async (query) => {
    expect((await post(query)).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it.each(["image/svg+xml", "text/plain", "multipart/form-data; boundary=x"])("415 với Content-Type %s", async (type) => {
    expect((await post(undefined, { headers: { "content-type": type } })).status).toBe(415);
  });

  it("413 khi quá 4 MB, kể cả khi không khai Content-Length", async () => {
    expect((await post(undefined, { headers: { "content-length": String(DESCRIPTION_IMAGE_MAX_BYTES + 1) } })).status).toBe(413);
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const stream = new ReadableStream({ pull: (controller) => (sent++ < 6 ? controller.enqueue(chunk) : controller.close()) });
    expect((await post(undefined, { body: stream })).status).toBe(413);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("429 khi tải quá nhanh", async () => {
    for (let i = 0; i < IMAGE_UPLOAD_RATE_LIMIT; i++) expect((await post()).status).toBe(201);
    expect((await post()).status).toBe(429);
  });

  it.each([
    ["not_found", 404],
    ["unsupported_type", 415],
    ["drive_not_connected", 403],
    ["drive_error", 502],
  ])("%s → %i", async (reason, status) => {
    mocks.upload.mockResolvedValue({ ok: false, reason });
    expect((await post()).status).toBe(status);
  });
});

describe("GET /api/files/images/[id]", () => {
  it("trả ảnh với header an toàn, chỉ lưu ở trình duyệt", async () => {
    mocks.read.mockResolvedValue({ ok: true, image: { type: "image/webp", bytes: BYTES } });
    const response = await get();
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "image/webp",
      "cache-control": expect.stringMatching(/^private/),
      vary: "Cookie",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
  });

  it("429 khi đọc quá nhanh", async () => {
    mocks.read.mockResolvedValue({ ok: true, image: { type: "image/webp", bytes: BYTES } });
    for (let i = 0; i < IMAGE_READ_RATE_LIMIT; i++) expect((await get()).status).toBe(200);
    expect((await get()).status).toBe(429);
  });

  it("id sai dạng → 404, không gọi Google", async () => {
    expect((await get("a/b")).status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it.each([
    ["not_found", 404],
    ["drive_not_connected", 403],
    ["drive_error", 502],
  ])("%s → %i, không cho lưu cache ảnh", async (reason, status) => {
    mocks.read.mockResolvedValue({ ok: false, reason });
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBeNull();
  });
});

describe("phiên và lỗi bất ngờ", () => {
  it.each([401, 503])("%i ở cả hai route", async (status) => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status });
    expect((await post()).status).toBe(status);
    expect((await get()).status).toBe(status);
  });

  it("lỗi ném ra → 500", async () => {
    mocks.upload.mockRejectedValue(new Error("x"));
    mocks.read.mockRejectedValue(new Error("x"));
    expect((await post()).status).toBe(500);
    expect((await get()).status).toBe(500);
  });
});
