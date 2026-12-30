import { ApiEnvelopeError, isApiTimeoutError, isRecord, requestJson } from "@/core/http/api-envelope";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { ImageOwner } from "@/shared/schemas";
import { DESCRIPTION_IMAGES_PATH, IMAGE_NAME_HEADER, isDescriptionImageSrc } from "@/shared/utils/google/description-images";
import { shrinkImage } from "./shrink-image";

const MESSAGES = {
  unreadable: "Trình duyệt không đọc được hình này.",
  tooLarge: "Hình quá nặng (tối đa 4 MB).",
  wrongType: "Chỉ nhận hình PNG, JPEG, WebP hoặc GIF.",
  notConnected: "Google Drive chưa kết nối.",
  notFound: "Công việc hoặc dự án không còn tồn tại.",
  unauthorized: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  tooMany: "Bạn tải nhiều hình quá nhanh. Đợi một phút rồi tải lại.",
  drive: "Google Drive đang lỗi hoặc phản hồi chậm.",
  generic: "Kiểm tra kết nối mạng rồi tải lại.",
} as const;

const MESSAGE_BY_STATUS: Readonly<Record<number, string>> = {
  401: MESSAGES.unauthorized,
  403: MESSAGES.notConnected,
  404: MESSAGES.notFound,
  413: MESSAGES.tooLarge,
  415: MESSAGES.wrongType,
  429: MESSAGES.tooMany,
  502: MESSAGES.drive,
};

/** Câu báo cho người dùng khi tải hình hỏng; không lộ message kỹ thuật. */
export function imageUploadErrorMessage(error: unknown): string {
  if (isApiTimeoutError(error)) return MESSAGES.drive;
  return (error instanceof ApiEnvelopeError && MESSAGE_BY_STATUS[error.status]) || MESSAGES.generic;
}

function srcFromBody(body: unknown): string | null {
  const src = isRecord(body) && isRecord(body.data) ? body.data.src : null;
  return typeof src === "string" && isDescriptionImageSrc(src) ? src : null;
}

function postImage(owner: ImageOwner, name: string, image: Blob): Promise<string> {
  const query = new URLSearchParams("taskId" in owner ? { taskId: owner.taskId } : { projectId: owner.projectId });
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": image.type, [IMAGE_NAME_HEADER]: encodeURIComponent(name) },
    body: image,
  };
  return requestJson(`${DESCRIPTION_IMAGES_PATH}?${query}`, init, srcFromBody, {
    timeoutMs: GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/files/images"],
  });
}

/** Thu nhỏ rồi tải hình vào thư mục Drive của công việc / dự án; trả `src`. Lỗi ném ra mang câu báo tiếng Việt. */
export async function uploadDescriptionImage(owner: ImageOwner, file: File): Promise<string> {
  const image = await shrinkImage(file).catch(() => {
    throw new Error(MESSAGES.unreadable);
  });
  if (!image) throw new Error(MESSAGES.tooLarge);
  try {
    return await postImage(owner, file.name, image);
  } catch (error) {
    throw new Error(imageUploadErrorMessage(error));
  }
}
