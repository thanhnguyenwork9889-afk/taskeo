import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESCRIPTION_IMAGE_MAX_BYTES } from "@/shared/utils/google/description-images";
import { imageUploadErrorMessage, uploadDescriptionImage } from "../../../services/images/description-image-api";
import { fitWithin, shrinkImage } from "../../../services/images/shrink-image";

const TOO_BIG = DESCRIPTION_IMAGE_MAX_BYTES + 1;

function image(type: string, size = 10): File {
  return new File([new Uint8Array(size)], "sơ đồ.png", { type });
}

/** Canvas giả: `sizes` là dung lượng ảnh vẽ lại theo từng loại. */
function stubCanvas(width: number, height: number, sizes: Record<string, number> = {}) {
  const drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => ({ width, height, close: vi.fn() }));
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage, fillRect: vi.fn() }),
      toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob([new Uint8Array(sizes[type] ?? 5)], { type })),
    }),
  });
  return drawImage;
}

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async (...args: [url: string, init: RequestInit]) => {
    void args;
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => stubCanvas(100, 100));
afterEach(() => vi.unstubAllGlobals());

describe("shrinkImage", () => {
  it("giữ tỉ lệ, không phóng to", () => {
    expect(fitWithin(4000, 1000)).toEqual({ width: 2000, height: 500 });
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
  });

  it.each(["image/png", "image/webp", "image/jpeg"])("%s vừa cỡ vẫn vẽ lại đúng kích thước, để bỏ vị trí chụp", async (type) => {
    const drawImage = stubCanvas(100, 50);
    const small = image(type);
    const result = await shrinkImage(small);
    expect(result).not.toBe(small);
    expect(result?.type).toBe(type);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 100, 50);
  });

  it("ảnh to → vẽ lại 2000 px cùng loại", async () => {
    const drawImage = stubCanvas(4000, 2000);
    expect((await shrinkImage(image("image/png")))?.type).toBe("image/png");
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2000, 1000);
  });

  it("PNG vẽ lại vẫn nặng → JPEG; JPEG cũng nặng → null", async () => {
    stubCanvas(4000, 2000, { "image/png": TOO_BIG });
    expect((await shrinkImage(image("image/png")))?.type).toBe("image/jpeg");
    stubCanvas(4000, 2000, { "image/png": TOO_BIG, "image/jpeg": TOO_BIG });
    expect(await shrinkImage(image("image/png"))).toBeNull();
  });

  it("GIF không vẽ lại; GIF quá nặng → null", async () => {
    const drawImage = stubCanvas(4000, 2000);
    const gif = image("image/gif");
    expect(await shrinkImage(gif)).toBe(gif);
    expect(await shrinkImage(image("image/gif", TOO_BIG))).toBeNull();
    expect(drawImage).not.toHaveBeenCalled();
  });
});

describe("shrinkImage · ảnh động", () => {
  const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

  it.each([
    ["image/webp", ascii("RIFF0000WEBPVP8X0000\x02")],
    ["image/png", ascii("....acTL....IDAT")],
  ])("%s động → giữ nguyên dù lớn hơn 2000 px", async (type, bytes) => {
    const drawImage = stubCanvas(4000, 2000);
    const file = new File([bytes], "a", { type });
    expect(await shrinkImage(file)).toBe(file);
    expect(drawImage).not.toHaveBeenCalled();
  });
});

describe("uploadDescriptionImage", () => {
  it("gửi ảnh với chủ ở query, tên ở header, trả src", async () => {
    const fetchMock = stubFetch(201, { data: { src: "/api/files/images/d1" }, error: null });
    expect(await uploadDescriptionImage({ projectId: "p1" }, image("image/png"))).toBe("/api/files/images/d1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/files/images?projectId=p1");
    expect(init.headers).toMatchObject({ "Content-Type": "image/png", "x-file-name": encodeURIComponent("sơ đồ.png") });
  });

  it("src lạ từ server → không chèn", async () => {
    stubFetch(201, { data: { src: "https://xau.vn/a.png" }, error: null });
    await expect(uploadDescriptionImage({ taskId: "t1" }, image("image/png"))).rejects.toThrow("Kiểm tra kết nối mạng");
  });

  it.each([
    [401, "Phiên đăng nhập"],
    [403, "chưa kết nối"],
    [404, "không còn tồn tại"],
    [413, "quá nặng"],
    [429, "quá nhanh"],
    [502, "Google Drive đang lỗi"],
    [500, "Kiểm tra kết nối mạng"],
  ])("lỗi %i → câu báo có %j, không lộ message của server", async (status, text) => {
    stubFetch(status, { data: null, error: { message: "SECRET" } });
    const failure = await uploadDescriptionImage({ taskId: "t1" }, image("image/png")).catch((error: Error) => error.message);
    expect(failure).toContain(text);
    expect(failure).not.toContain("SECRET");
  });

  it("ảnh không đọc được, ảnh quá nặng → báo, không gọi server", async () => {
    const fetchMock = stubFetch(201, {});
    vi.stubGlobal("createImageBitmap", async () => Promise.reject(new Error("decode")));
    await expect(uploadDescriptionImage({ taskId: "t1" }, image("image/png"))).rejects.toThrow("không đọc được");
    await expect(uploadDescriptionImage({ taskId: "t1" }, image("image/gif", TOO_BIG))).rejects.toThrow("quá nặng");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("mất mạng → câu chung", () => expect(imageUploadErrorMessage(new TypeError("Failed to fetch"))).toContain("kết nối mạng"));
});
