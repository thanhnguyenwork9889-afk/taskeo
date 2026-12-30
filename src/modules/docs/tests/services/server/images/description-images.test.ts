import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  task: vi.fn(),
  project: vi.fn(),
  hasGoogleScope: vi.fn(),
  ensureSpaceFolderId: vi.fn(),
  ensureProjectFolderId: vi.fn(),
  createDriveImage: vi.fn(),
  readDriveImage: vi.fn(),
}));

vi.mock("@/core/db", () => ({ prisma: { task: { findFirst: mocks.task }, project: { findFirst: mocks.project } } }));
vi.mock("@/core/google/oauth/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("@/core/google/drive-folders/drive-folder-sync", () => ({
  ensureSpaceFolderId: mocks.ensureSpaceFolderId,
  ensureProjectFolderId: mocks.ensureProjectFolderId,
}));
vi.mock("../../../../services/server/images/google-drive-images", () => ({
  createDriveImage: mocks.createDriveImage,
  readDriveImage: mocks.readDriveImage,
}));

import { withGoogleDeadline } from "@/core/google/deadline";
import { readDescriptionImage, uploadDescriptionImage } from "../../../../services/server/images/description-images";

const USER = "user-1";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SPACE = { id: "sp-1", name: "Không gian", driveFolderId: null };
const PROJECT = { id: "pj-1", name: "Dự án", driveFolderId: null };
const upload = (owner: { taskId: string } | { projectId: string }, bytes = PNG) =>
  uploadDescriptionImage(USER, { owner, name: "a.png", bytes });
const usedFolder = () => mocks.createDriveImage.mock.calls[0][1].parentId;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.hasGoogleScope.mockResolvedValue(true);
  mocks.ensureSpaceFolderId.mockResolvedValue("space-folder");
  mocks.ensureProjectFolderId.mockResolvedValue("project-folder");
  mocks.createDriveImage.mockResolvedValue({ status: "ok", value: "img-1" });
  mocks.task.mockResolvedValue({ space: SPACE, project: PROJECT });
});

describe("uploadDescriptionImage", () => {
  it("ảnh của công việc trong dự án vào thư mục dự án", async () => {
    await expect(upload({ taskId: "t-1" })).resolves.toEqual({ ok: true, id: "img-1" });
    expect(usedFolder()).toBe("project-folder");
    expect(mocks.task.mock.calls[0][0].where).toEqual({ id: "t-1", userId: USER });
  });

  it("không có dự án → thư mục không gian; không có cả hai → thư mục gốc", async () => {
    mocks.task.mockResolvedValueOnce({ space: SPACE, project: null });
    await upload({ taskId: "t-1" });
    expect(usedFolder()).toBe("space-folder");

    mocks.createDriveImage.mockClear();
    mocks.task.mockResolvedValueOnce({ space: null, project: null });
    await upload({ taskId: "t-1" });
    expect(usedFolder()).toBeNull();
  });

  it("ảnh của dự án vào thư mục dự án", async () => {
    mocks.project.mockResolvedValue({ ...PROJECT, space: SPACE });
    await expect(upload({ projectId: "pj-1" })).resolves.toEqual({ ok: true, id: "img-1" });
    expect(mocks.project.mock.calls[0][0].where).toEqual({ id: "pj-1", userId: USER });
  });

  it("công việc / dự án không thuộc user → not_found, không gọi Google", async () => {
    mocks.task.mockResolvedValue(null);
    mocks.project.mockResolvedValue(null);
    await expect(upload({ taskId: "t-1" })).resolves.toEqual({ ok: false, reason: "not_found" });
    await expect(upload({ projectId: "pj-1" })).resolves.toEqual({ ok: false, reason: "not_found" });
    expect(mocks.createDriveImage).not.toHaveBeenCalled();
  });

  it("nội dung không phải ảnh → unsupported_type, không truy vấn", async () => {
    await expect(upload({ taskId: "t-1" }, new TextEncoder().encode("<svg>"))).resolves.toEqual({ ok: false, reason: "unsupported_type" });
    expect(mocks.task).not.toHaveBeenCalled();
  });

  it("chưa kết nối Drive, không có thư mục, Google lỗi → lý do tương ứng", async () => {
    mocks.hasGoogleScope.mockResolvedValueOnce(false);
    await expect(upload({ taskId: "t-1" })).resolves.toEqual({ ok: false, reason: "drive_not_connected" });
    mocks.ensureProjectFolderId.mockResolvedValueOnce(null);
    await expect(upload({ taskId: "t-1" })).resolves.toEqual({ ok: false, reason: "drive_error" });
    mocks.createDriveImage.mockResolvedValueOnce({ status: "error" });
    await expect(upload({ taskId: "t-1" })).resolves.toEqual({ ok: false, reason: "drive_error" });
  });

  it("gần hết hạn tổng thì không bắt đầu tải lên", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(withGoogleDeadline(1000, undefined, () => upload({ taskId: "t-1" }))).resolves.toEqual({ ok: false, reason: "drive_error" });
    expect(mocks.createDriveImage).not.toHaveBeenCalled();
  });
});

describe("readDescriptionImage", () => {
  it.each([
    [{ status: "ok", value: { type: "image/png", bytes: PNG } }, { ok: true, image: { type: "image/png", bytes: PNG } }],
    [{ status: "ok", value: null }, { ok: false, reason: "not_found" }],
    [{ status: "not_connected" }, { ok: false, reason: "drive_not_connected" }],
    [{ status: "error" }, { ok: false, reason: "drive_error" }],
  ])("%j", async (read, expected) => {
    mocks.readDriveImage.mockResolvedValue(read);
    await expect(readDescriptionImage(USER, "img-1")).resolves.toEqual(expected);
  });
});
