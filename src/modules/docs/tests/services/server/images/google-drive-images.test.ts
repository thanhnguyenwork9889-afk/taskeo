import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DriveFilesClient } from "@/core/google/drive-folders/drive-folders";
import type { DriveProvisionDeps } from "@/core/google/drive-folders/drive-provision";
import { DESCRIPTION_IMAGE_MAX_BYTES } from "@/shared/utils/google/description-images";

vi.mock("@/core/google/oauth/granted-scopes", () => ({ hasGoogleScope: vi.fn() }));

import { createDriveImage, readDriveImage } from "../../../../services/server/images/google-drive-images";

const USER = "user-1";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const INPUT = { name: "Ảnh.png", type: "image/png" as const, bytes: PNG, parentId: "folder-1" };
const META = { size: "10", trashed: false, appProperties: { taskeoRole: "description-image" } };

const get = vi.fn();
const list = vi.fn();
const create = vi.fn();
const hasDriveScope = vi.fn();

function deps(overrides: Partial<DriveProvisionDeps> = {}): DriveProvisionDeps {
  return { hasDriveScope, getDrive: async () => ({ files: { get, list, create } }) as unknown as DriveFilesClient, ...overrides };
}

const googleError = (status: number) => Object.assign(new Error("SECRET"), { status, config: { url: "SECRET" }, response: { status, data: {} } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  hasDriveScope.mockResolvedValue(true);
});

describe("createDriveImage", () => {
  it("tải nội dung vào đúng thư mục và đánh dấu là ảnh mô tả", async () => {
    create.mockResolvedValue({ data: { id: "img-1" } });

    await expect(createDriveImage(USER, INPUT, deps())).resolves.toEqual({ status: "ok", value: "img-1" });

    const [params] = create.mock.calls[0];
    expect(params.requestBody).toEqual({
      name: "Ảnh.png",
      mimeType: "image/png",
      parents: ["folder-1"],
      appProperties: { taskeoRole: "description-image" },
    });
    const sent: Buffer[] = [];
    for await (const chunk of params.media.body) sent.push(chunk);
    expect(new Uint8Array(Buffer.concat(sent))).toEqual(PNG);
  });

  it("không có thư mục thì dùng thư mục gốc của Zest Desk", async () => {
    list.mockResolvedValue({ data: { files: [{ id: "root-1" }] } });
    create.mockResolvedValue({ data: { id: "img-1" } });
    await createDriveImage(USER, { ...INPUT, parentId: null }, deps());
    expect(create.mock.calls[0][0].requestBody.parents).toEqual(["root-1"]);
  });

  it("chưa cấp quyền Drive → not_connected, không gọi Google", async () => {
    hasDriveScope.mockResolvedValue(false);
    await expect(createDriveImage(USER, INPUT, deps())).resolves.toEqual({ status: "not_connected" });
    expect(create).not.toHaveBeenCalled();
  });

  it("Google lỗi hoặc quá hạn → error, log không lộ thông điệp", async () => {
    create.mockRejectedValueOnce(googleError(500)).mockReturnValueOnce(new Promise(() => undefined));
    await expect(createDriveImage(USER, INPUT, deps())).resolves.toEqual({ status: "error" });
    await expect(createDriveImage(USER, INPUT, deps({ totalTimeoutMs: 10 }))).resolves.toEqual({ status: "error" });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("SECRET");
  });
});

describe("readDriveImage", () => {
  const respond = (meta: object, content: Uint8Array = PNG) =>
    get.mockImplementation(async (params: { alt?: string }) => ({ data: params.alt === "media" ? content.slice().buffer : meta }));

  it("trả nội dung và loại ảnh theo chữ ký", async () => {
    respond(META);
    await expect(readDriveImage(USER, "img-1", deps())).resolves.toEqual({ status: "ok", value: { type: "image/png", bytes: PNG } });
  });

  it.each([
    ["không có dấu", { ...META, appProperties: undefined }],
    ["mang dấu khác", { ...META, appProperties: { taskeoRole: "space" } }],
    ["trong thùng rác", { ...META, trashed: true }],
    ["quá lớn", { ...META, size: String(DESCRIPTION_IMAGE_MAX_BYTES + 1) }],
  ])("file %s → null, không tải nội dung", async (_name, meta) => {
    respond(meta);
    await expect(readDriveImage(USER, "img-1", deps())).resolves.toEqual({ status: "ok", value: null });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("nội dung đã bị thay bằng thứ không phải ảnh → null", async () => {
    respond(META, new TextEncoder().encode("<html>"));
    await expect(readDriveImage(USER, "img-1", deps())).resolves.toEqual({ status: "ok", value: null });
  });

  it("Google trả 404 (file của người khác) → null; lỗi 500 → error", async () => {
    get.mockRejectedValueOnce(googleError(404)).mockRejectedValueOnce(googleError(500));
    await expect(readDriveImage(USER, "img-1", deps())).resolves.toEqual({ status: "ok", value: null });
    await expect(readDriveImage(USER, "img-1", deps())).resolves.toEqual({ status: "error" });
  });
});
