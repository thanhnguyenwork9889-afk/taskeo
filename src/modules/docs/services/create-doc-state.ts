import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import type { NamedOption } from "@/shared/types/types";
import { CreateDocRequestError } from "./create-doc-api";

// Logic thuần cho hộp thoại tạo tài liệu ở chế độ configured (T017). Tách khỏi component để test không cần jsdom.

export type CreateDocDialogState = "connect" | "no_spaces" | "ready";

export interface CreateDocDialogStateInput {
  driveConnected: boolean;
  spaceCount: number;
}

/** Chưa kết nối Drive → mời kết nối; còn lại theo số không gian trong workspace. */
export function createDocDialogState({ driveConnected, spaceCount }: CreateDocDialogStateInput): CreateDocDialogState {
  if (!driveConnected) return "connect";
  return spaceCount > 0 ? "ready" : "no_spaces";
}

/**
 * Không gian chọn sẵn: ID yêu cầu có trong danh sách → giữ; không (không gian vừa bị xoá, hoặc
 * không yêu cầu) → không gian đầu tiên; danh sách rỗng → `""`.
 */
export function initialSpaceId(requested: string | undefined, spaces: readonly NamedOption[]): string {
  const match = spaces.find((space) => space.id === requested);
  return match?.id ?? spaces[0]?.id ?? "";
}

/** Dự án chọn sẵn: có trong danh sách → giữ, không → `""` (không gắn dự án). */
export function initialProjectId(requested: string | undefined, projects: readonly NamedOption[]): string {
  return projects.find((project) => project.id === requested)?.id ?? "";
}

/** Lựa chọn bị mất (bị xoá ở tab / máy khác): phải báo cho người dùng, không đổi âm thầm. */
export type LostPlacement = "space" | "project" | null;

export interface ResolvePlacementInput<P> {
  spaces: readonly NamedOption[];
  projects: readonly P[];
  /** Không gian người dùng / nơi mở hộp thoại muốn; rỗng = không yêu cầu. */
  wantedSpaceId: string;
  /** `""` = không gắn dự án. */
  wantedProjectId: string;
}

/** Lựa chọn hợp lệ theo danh sách hiện có: còn thì giữ; không gian mất → không gian đầu; dự án mất → `""`. */
export function resolvePlacement<P extends NamedOption & { spaceId: string }>(input: ResolvePlacementInput<P>) {
  const { spaces, projects, wantedSpaceId, wantedProjectId } = input;
  const spaceId = initialSpaceId(wantedSpaceId, spaces);
  const inSpace = projects.filter((project) => project.spaceId === spaceId);
  const projectId = initialProjectId(wantedProjectId, inSpace);
  let lost: LostPlacement = null;
  if (wantedSpaceId.trim() && spaceId !== wantedSpaceId) lost = "space";
  else if (wantedProjectId.trim() && !projectId) lost = "project";
  return { spaceId, projectId, projects: inSpace, lost };
}

const RECENT_HINT = "hãy xem Tài liệu gần đây trước khi thử lại";

const MESSAGES = {
  notConnected: "Taskeo chưa có quyền với Google Drive. Hãy kết nối Google Drive rồi thử lại.",
  drive: `Google Drive đang lỗi hoặc phản hồi chậm. Tài liệu có thể đã được tạo — ${RECENT_HINT}.`,
  timeout: `Tạo tài liệu quá lâu. Tài liệu có thể đã được tạo — ${RECENT_HINT}.`,
  notFound: "Không gian hoặc dự án đã chọn không còn tồn tại. Hãy chọn lại.",
  unauthorized: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  generic: "Không tạo được tài liệu. Kiểm tra kết nối mạng rồi thử lại.",
} as const;

/**
 * Lỗi của lượt tạo / gắn mà file vẫn có thể đã được lưu (quá hạn chờ, hoặc 502 — gồm server hết hạn tổng):
 * câu báo nói "có thể đã…" nên nơi gọi phải làm mới danh sách file.
 */
export function isOutcomeUnknown(error: unknown): boolean {
  return isApiTimeoutError(error) || (error instanceof CreateDocRequestError && error.status === 502);
}

/** Câu thông báo tiếng Việt cho lỗi khi tạo tài liệu; không lộ message kỹ thuật. */
export function createDocErrorMessage(error: unknown): string {
  if (!(error instanceof CreateDocRequestError)) return MESSAGES.generic;
  if (error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE) return MESSAGES.notConnected;
  if (error.status === 0 && error.code === API_TIMEOUT_CODE) return MESSAGES.timeout;
  if (error.status === 502) return MESSAGES.drive;
  if (error.status === 404) return MESSAGES.notFound;
  if (error.status === 401) return MESSAGES.unauthorized;
  return MESSAGES.generic;
}
