// Kiểu dữ liệu phía client. Giá trị enum trùng với prisma/schema.prisma để sau này
// đổi nguồn dữ liệu từ localStorage sang API mà không phải sửa giao diện.

import type { SPACE_ICONS } from "@/shared/constants/labels";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "PAUSED" | "DONE";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type ProjectStatus = "ACTIVE" | "ON_HOLD" | "DONE" | "ARCHIVED";
export type DocKind = "doc" | "sheet" | "slide";
export type SpaceIcon = (typeof SPACE_ICONS)[number];
export type ActivityType = "task_created" | "task_done" | "task_updated" | "project_created" | "doc_created";

/** Ngày dạng YYYY-MM-DD (không có giờ, theo giờ địa phương). */
export type ISODate = string;

export interface Space {
  id: string;
  name: string;
  description: string;
  color: string;
  tint: string;
  icon: SpaceIcon;
  driveFolderId: string | null;
}

export interface Project {
  id: string;
  spaceId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  dueDate: ISODate | null;
}

export interface Task {
  id: string;
  spaceId: string | null;
  projectId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: ISODate | null;
  completedAt: string | null;
  addToCalendar: boolean;
  linkedFileIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  id: string;
  name: string;
  kind: DocKind;
  spaceId: string;
  projectId: string | null;
  modifiedAt: string;
  /** Liên kết Google Drive (file gắn qua Picker hoặc tạo trên Drive). */
  url: string | null;
}

export interface Activity {
  id: string;
  type: ActivityType;
  entityId: string | null;
  message: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  start: string;
  end: string;
  title: string;
  subtitle: string;
  color: string;
  /** `true` khi là sự kiện cả ngày (`start` là nhãn, `end` rỗng). Tuỳ chọn: dữ liệu mẫu không có. */
  allDay?: boolean;
  /** Liên kết mở sự kiện trên Google Calendar (T087); chỉ có khi là URL https của Google Calendar. Dữ liệu mẫu không có. */
  htmlLink?: string;
}

/**
 * Sự kiện nhìn từ **một ngày** (một ô lưới, thẻ "hôm nay"): bản sao do `eventOnDay` tạo, không
 * phải object sự kiện dùng chung. Ngày giữa của sự kiện nhiều ngày thì mang `allDay: true`.
 */
export interface CalendarDayEvent extends CalendarEvent {
  /** `true` ở ngày cuối của sự kiện có giờ kéo nhiều ngày: hiện giờ kết thúc ("đến HH:mm"). */
  endsToday?: boolean;
}

/**
 * Sự kiện kèm khoảng ngày nó phủ, cho lưới tuần / tháng (T021). `endDate` **inclusive**: sự
 * kiện cả ngày 3 ngày có `endDate` là ngày cuối thật, không phải mốc exclusive của Google.
 * Kế thừa `CalendarEvent` nên thẻ Tổng quan, `SAMPLE_EVENTS` và `TodayEventsResponse` không đổi.
 */
export interface CalendarRangeEvent extends CalendarEvent {
  date: ISODate;
  endDate: ISODate;
  /** Sự kiện nhiều ngày kết thúc đúng lúc ngày sau `endDate` bắt đầu: `endDate` được phủ trọn. */
  endsAtMidnight?: boolean;
}

export interface WorkspaceState {
  version: 1;
  spaces: Space[];
  projects: Project[];
  tasks: Task[];
  files: WorkspaceFile[];
  activities: Activity[];
}

/** File Google Docs / Sheets / Slides thật trên Drive, nằm trong thư mục không gian / dự án của user. */
export interface DriveFileItem {
  id: string;
  name: string;
  kind: DocKind;
  /** Liên kết mở file (lối tắt: mở file đích); `null` nếu không phải liên kết Drive HTTPS. */
  url: string | null;
  modifiedAt: string;
  spaceId: string;
  /** `null` khi file nằm thẳng trong thư mục không gian. */
  projectId: string | null;
  spaceName: string;
  projectName: string | null;
  /** `true` khi là lối tắt Drive do Taskeo tạo (file gắn qua Picker); `id` là id lối tắt, `url` mở file đích. */
  shortcut: boolean;
  /**
   * `true` khi file đích của lối tắt đã bị xoá / vào thùng rác / không còn truy cập được (T035).
   * Chỉ có ở lối tắt trong danh sách theo phạm vi (`spaceId` / `projectId`); không kiểm được → không có.
   */
  targetMissing?: boolean;
}

/** File Google Docs / Sheets / Slides đã gắn vào một công việc (bảng `TaskFile`, T028). */
export interface TaskFileItem {
  /** Id file đích trên Drive (không bao giờ là id lối tắt). */
  driveFileId: string;
  name: string;
  kind: DocKind;
  /** Liên kết sửa file; `null` nếu `driveFileId` không dựng được liên kết Drive HTTPS. */
  url: string | null;
  /** Thời điểm gắn (ISO). */
  createdAt: string;
}

/** Phần `data` của `GET /api/tasks/[id]/files`. */
export interface TaskFilesResponse {
  files: TaskFileItem[];
}

/** Phần `data` của `POST /api/tasks/[id]/files`. */
export interface AttachTaskFileResponse {
  file: TaskFileItem;
}

/** Phần `data` của `GET /api/files`. */
export interface ListFilesResponse {
  files: DriveFileItem[];
}

/** Số file của một không gian / dự án; `capped: true` khi còn trang chưa đọc (số thật ≥ `count`). */
export interface DriveFileCount {
  count: number;
  capped: boolean;
}

/**
 * Phần `data` của `GET /api/files/counts`. Số của không gian gồm cả file trong dự án của nó. Không
 * gian không đếm được (quá trần truy vấn) vắng mặt trong `spaces` và dự án của nó vắng trong `projects`.
 */
export interface DriveFileCounts {
  spaces: Record<string, DriveFileCount>;
  projects: Record<string, DriveFileCount>;
}

/** Phần `data` của `POST /api/files`. */
export interface CreateFileResponse {
  file: DriveFileItem;
}

/** Phần `data` của `POST /api/files/attach`. */
export interface AttachFileResponse {
  file: DriveFileItem;
}

/** Phần `data` của `DELETE /api/files/[id]` (T035): id lối tắt đã bỏ gắn. */
export interface UnlinkFileResponse {
  id: string;
}

/** Phần `data` của `GET /api/drive/picker-token`: access token ngắn hạn + cấu hình Google Picker. */
export interface PickerTokenResponse {
  accessToken: string;
  /** ISO 8601; `null` khi Google không báo hạn. */
  expiresAt: string | null;
  /** API key của Picker (`setDeveloperKey`). */
  developerKey: string;
  /** Project number Google Cloud (`setAppId`). */
  appId: string;
}

/** Dung lượng Google (byte) từ Drive `about.get` → `storageQuota`. `limit` null = không giới hạn. */
export interface DriveStorage {
  usage: number;
  limit: number | null;
  usageInDrive: number;
  usageInDriveTrash: number;
}

/** Phần `data` của `GET /api/drive/storage`. */
export interface DriveStorageResponse {
  storage: DriveStorage;
}

/** Phần `data` của `GET /api/calendar/today`: sự kiện hôm nay của lịch `primary`. */
export interface TodayEventsResponse {
  events: CalendarDayEvent[];
}

/** Phần `data` của `GET /api/calendar/events`: sự kiện lịch `primary` trong một khoảng ngày. */
export interface RangeEventsResponse {
  events: CalendarRangeEvent[];
  /**
   * `true` khi cửa sổ có nhiều sự kiện hơn trần `RANGE_EVENTS_LIMIT` và danh sách bị cắt ở đuôi
   * (giữ các sự kiện sớm nhất); `false` khi `events` là đủ cả cửa sổ.
   */
  truncated: boolean;
}

/** Một lựa chọn `{ id, name }` kèm mô tả: ô chọn không gian / dự án và hộp thoại tìm kiếm. */
export interface NamedOption {
  id: string;
  name: string;
  description: string;
}

/**
 * Số liệu công việc cho thẻ "Hoạt động của tôi" (`GET /api/tasks/stats`, T088): đếm theo trạng thái ở server
 * thay vì tải mọi công việc. `overdue` tính theo `today` client gửi lên (cùng định nghĩa `isOverdue`: chưa xong
 * và hạn trước hôm nay). `recentDoneTaskIds` là id các việc đang `DONE` hoàn thành từ `from` trở lại đây, để
 * biểu đồ bỏ những việc đã mở lại.
 */
export interface TaskStats {
  total: number;
  done: number;
  todo: number;
  inProgress: number;
  overdue: number;
  recentDoneTaskIds: string[];
}

