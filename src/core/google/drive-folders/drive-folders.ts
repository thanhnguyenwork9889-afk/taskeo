import "server-only";

// Chỉ import kiểu: bị xoá lúc compile, nên nạp module này không kéo theo `googleapis`.
import type { drive_v3 } from "googleapis";

import { APP_NAME } from "@/core/app";

import { DRIVE_FOLDER_MIME, rootFolderQuery } from "../drive-query";

/** appProperties Zest Desk gắn lên thư mục Drive do app tạo. */
type TaskeoAppProperties =
  | { taskeoRole: "root" }
  | { taskeoRole: "space"; taskeoSpaceId: string }
  | { taskeoRole: "project"; taskeoProjectId: string };

type TaskeoAppPropertyKey = TaskeoAppProperties extends infer Variant
  ? Variant extends unknown
    ? keyof Variant
    : never
  : never;

/** `appProperties` để xoá mọi khoá Zest Desk trên một thư mục (Drive v3 xoá khoá khi đặt `null`). */
export function clearedTaskeoAppProperties(): drive_v3.Schema$File["appProperties"] {
  const cleared: Record<TaskeoAppPropertyKey, null> = { taskeoRole: null, taskeoSpaceId: null, taskeoProjectId: null };
  return cleared as unknown as drive_v3.Schema$File["appProperties"];
}

/** Tuỳ chọn mỗi request. */
export interface DriveRequestOptions {
  signal?: AbortSignal;
}

/** Phần nhỏ nhất của client Drive v3 mà app dùng (dễ giả lập trong test). */
export interface DriveFilesClient {
  about: {
    get(
      params: drive_v3.Params$Resource$About$Get,
      options?: DriveRequestOptions,
    ): Promise<{ data: drive_v3.Schema$About }>;
  };
  files: {
    /** Đọc metadata một file (chỉ `fields` đã xin). */
    get(
      params: drive_v3.Params$Resource$Files$Get,
      options?: DriveRequestOptions,
    ): Promise<{ data: drive_v3.Schema$File }>;
    list(
      params: drive_v3.Params$Resource$Files$List,
      options?: DriveRequestOptions,
    ): Promise<{ data: drive_v3.Schema$FileList }>;
    create(
      params: drive_v3.Params$Resource$Files$Create,
      options?: DriveRequestOptions,
    ): Promise<{ data: drive_v3.Schema$File }>;
    /** Sửa metadata một file. */
    update(
      params: drive_v3.Params$Resource$Files$Update,
      options?: DriveRequestOptions,
    ): Promise<{ data: drive_v3.Schema$File }>;
  };
}

/** Drive trả về thư mục vừa tạo mà không có `id`. */
export class DriveFolderMissingIdError extends Error {
  constructor() {
    super("Drive không trả id thư mục vừa tạo");
    this.name = "DriveFolderMissingIdError";
  }
}

/** Tạo thư mục Drive, trả id. `name` phải đã chuẩn hoá (xem `toDriveFolderName`). */
export async function createFolder(
  drive: DriveFilesClient,
  input: { name: string; parentId?: string; appProperties: TaskeoAppProperties },
  { signal }: DriveRequestOptions = {},
): Promise<string> {
  const { name, parentId, appProperties } = input;
  signal?.throwIfAborted();
  const res = await drive.files.create(
    {
      requestBody: {
        name,
        mimeType: DRIVE_FOLDER_MIME,
        appProperties,
        ...(parentId && { parents: [parentId] }),
      },
      fields: "id",
    },
    { signal },
  );
  const id = res.data.id;
  if (!id) throw new DriveFolderMissingIdError();
  return id;
}

/** Trả id thư mục gốc của Zest Desk; chưa có thì tạo ở My Drive. */
export async function ensureRootFolder(
  drive: DriveFilesClient,
  { signal }: DriveRequestOptions = {},
): Promise<string> {
  signal?.throwIfAborted();
  const res = await drive.files.list(
    {
      q: rootFolderQuery(),
      spaces: "drive",
      fields: "files(id)",
      pageSize: 1,
      orderBy: "createdTime",
    },
    { signal },
  );
  const existing = res.data.files?.find((f) => f.id)?.id;
  if (existing) return existing;
  return createFolder(drive, { name: APP_NAME, appProperties: { taskeoRole: "root" } }, { signal });
}
