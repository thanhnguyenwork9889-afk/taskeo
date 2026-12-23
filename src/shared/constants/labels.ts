import { RANGE_EVENTS_LIMIT } from "@/shared/utils/calendar-events";
import type { CalendarView } from "@/shared/utils/calendar-window";
import type { SearchGroupId } from "@/shared/utils/search";
import type { ActivityType, DocKind, Priority, ProjectStatus, SpaceIcon, TaskStatus } from "@/shared/types/types";

export const TASK_STATUSES: readonly TaskStatus[] = ["TODO", "IN_PROGRESS", "PAUSED", "DONE"];
export const PRIORITIES: readonly Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
export const PROJECT_STATUSES: readonly ProjectStatus[] = ["ACTIVE", "ON_HOLD", "DONE", "ARCHIVED"];
export const DOC_KINDS: readonly DocKind[] = ["doc", "sheet", "slide"];
export const ACTIVITY_TYPES = [
  "task_created",
  "task_done",
  "task_updated",
  "project_created",
  "doc_created",
] as const satisfies readonly ActivityType[];

/** Câu thông báo mặc định theo loại hoạt động (demo và server dùng chung). */
export const ACTIVITY_MESSAGE: Record<ActivityType, string> = {
  task_created: "Tạo công việc",
  task_done: "Hoàn thành công việc",
  task_updated: "Cập nhật công việc",
  project_created: "Tạo dự án",
  doc_created: "Tạo tài liệu",
};

export const STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: "Chưa bắt đầu",
  IN_PROGRESS: "Đang tiến hành",
  PAUSED: "Tạm dừng",
  DONE: "Xong",
};

export const STATUS_STYLE: Record<TaskStatus, string> = {
  TODO: "bg-slate-100 text-slate-600",
  IN_PROGRESS: "bg-blue-50 text-blue-700",
  PAUSED: "bg-amber-50 text-amber-800",
  DONE: "bg-emerald-50 text-emerald-700",
};

export const OVERDUE_STYLE = "bg-red-50 text-red-700";

export const PRIORITY_LABEL: Record<Priority, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  URGENT: "Khẩn cấp",
};

export const PRIORITY_STYLE: Record<Priority, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-blue-50 text-blue-700",
  HIGH: "bg-amber-50 text-amber-800",
  URGENT: "bg-red-50 text-red-700",
};

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  ACTIVE: "Đang chạy",
  ON_HOLD: "Tạm dừng",
  DONE: "Xong",
  ARCHIVED: "Lưu trữ",
};

export const PROJECT_STATUS_STYLE: Record<ProjectStatus, { badge: string; accent: string }> = {
  ACTIVE: { badge: "bg-blue-50 text-blue-700", accent: "#7960CE" },
  ON_HOLD: { badge: "bg-amber-50 text-amber-800", accent: "#BC8A30" },
  DONE: { badge: "bg-emerald-50 text-emerald-700", accent: "#3B9470" },
  ARCHIVED: { badge: "bg-slate-100 text-slate-600", accent: "#64748B" },
};

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  doc: "Soạn thảo",
  sheet: "Bảng tính",
  slide: "Trình chiếu",
};

/** Nhãn lối tắt Drive (file gốc nằm chỗ khác, được gắn vào thư mục Taskeo) — T018. */
export const ATTACHED_LABEL = "Đã gắn";
/** Câu báo sau khi bỏ gắn file Drive khỏi công việc (T033): "Đã bỏ gắn “tên”". */
export const DETACHED_LABEL = "Đã bỏ gắn";
export const ATTACHED_TITLE = "Lối tắt tới file gốc trên Drive, được gắn vào thư mục Taskeo";

/** Nút gỡ lối tắt khỏi thư mục không gian / dự án (T035); lối tắt vào thùng rác Drive, file gốc không đổi. */
export const UNLINK_LABEL = "Bỏ gắn";
/** `aria-label` của nút bỏ gắn trên một dòng file. */
export function unlinkAriaLabel(name: string): string {
  return `${UNLINK_LABEL} ${name}`;
}
/** Câu báo sau khi bỏ gắn file khỏi không gian / dự án. */
export function unlinkedMessage(name: string): string {
  return `${DETACHED_LABEL} “${name}”`;
}
/** Nhãn thay "Đã gắn" khi file đích của lối tắt không còn mở được (T035). */
export const TARGET_MISSING_LABEL = "File gốc đã bị xoá";
export const TARGET_MISSING_TITLE =
  "File gốc trên Drive đã bị xoá, vào thùng rác hoặc bạn không còn quyền mở. Bỏ gắn để dọn lối tắt này.";

export const DOC_KIND_STYLE: Record<DocKind, string> = {
  doc: "bg-blue-50 text-blue-600",
  sheet: "bg-emerald-50 text-emerald-700",
  slide: "bg-amber-50 text-amber-700",
};

/**
 * Nhãn tiếng Việt của cách xem lịch (T021): nút Tuần / Tháng trên thanh điều hướng, tiền tố
 * tiêu đề trang ("Tuần 10/11 – 16/11/2026") và nhãn khung chờ đều dùng chung một bảng này.
 */
export const CALENDAR_VIEW_LABEL: Record<CalendarView, string> = {
  day: "Ngày",
  week: "Tuần",
  month: "Tháng",
};

/** Nhãn hướng của nút Trước / Sau: "Trước" một mình không nói rõ trước cái gì. */
export const CALENDAR_DIRECTION_LABEL: Record<CalendarView, { previous: string; next: string }> = {
  day: { previous: "Ngày trước", next: "Ngày sau" },
  week: { previous: "Tuần trước", next: "Tuần sau" },
  month: { previous: "Tháng trước", next: "Tháng sau" },
};

/**
 * Nhãn 7 cột của lưới lịch, **tuần bắt đầu thứ Hai** (quyết định D7, trùng `WEEK_START_DAY` của
 * `shared/utils/calendar-window.ts` nên cột 1 luôn là ngày `window.from`).
 *
 * `short` hiện trên màn hình (ô chỉ rộng ~50 px ở mobile 390 px nên "Thứ Hai" sẽ vỡ), `full`
 * nằm trong `sr-only` để trình đọc màn hình đọc đủ. Không dùng `<abbr title>`: nhiều trình đọc
 * bỏ qua `title`, còn `sr-only` thì luôn được đọc.
 */
export const CALENDAR_WEEKDAYS: readonly { short: string; full: string }[] = [
  { short: "T2", full: "Thứ Hai" },
  { short: "T3", full: "Thứ Ba" },
  { short: "T4", full: "Thứ Tư" },
  { short: "T5", full: "Thứ Năm" },
  { short: "T6", full: "Thứ Sáu" },
  { short: "T7", full: "Thứ Bảy" },
  { short: "CN", full: "Chủ nhật" },
];

/**
 * Ghi chú dưới lưới trang Lịch khi server đã đọc tới trần `limit` sự kiện mà Google vẫn còn trang
 * (T038, cờ `truncated` của `GET /api/calendar/events`). Lịch xếp theo giờ bắt đầu nên phần bị
 * bỏ là các ngày **cuối** cửa sổ.
 */
export function calendarTruncatedNote(limit: number): string {
  return `Lịch quá dày: chỉ hiện tối đa ${limit} sự kiện đầu của khoảng này`;
}

/** Câu hiện trên trang Lịch, số lấy từ trần chung `RANGE_EVENTS_LIMIT` của `shared/utils/calendar-events`. */
export const CALENDAR_TRUNCATED_NOTE = calendarTruncatedNote(RANGE_EVENTS_LIMIT);

/** Tiêu đề 4 nhóm kết quả của hộp thoại tìm kiếm Ctrl+K (T023), theo `SEARCH_GROUP_ORDER`. */
export const SEARCH_GROUP_LABEL: Record<SearchGroupId, string> = {
  task: "Công việc",
  project: "Dự án",
  space: "Không gian",
  doc: "Tài liệu",
};

/** Chữ của màn hình lỗi render (`app/(app)/error.tsx` và `app/global-error.tsx`, T026). */
export const ERROR_BOUNDARY_LABELS = {
  title: "Đã có lỗi xảy ra",
  description: "Trang này gặp sự cố khi hiển thị. Hãy thử lại; nếu vẫn lỗi, tải lại trang.",
  retry: "Thử lại",
} as const;

/** Câu toast khi API báo quyền Google đã bị thu hồi (T95c), theo loại quyền. */
export const REVOKED_GRANT_MESSAGE: Record<"drive" | "calendar" | "gmail", string> = {
  drive: "Quyền Google Drive đã bị thu hồi. Hãy kết nối lại Google Drive để tiếp tục dùng tài liệu.",
  calendar: "Quyền Google Calendar đã bị thu hồi. Hãy kết nối lại Google Calendar để tiếp tục dùng lịch.",
  gmail: "Quyền Gmail đã bị thu hồi. Hãy kết nối lại Gmail để xem số thư chưa đọc.",
};

export interface SpacePaletteEntry {
  /** Màu chính (hex). */
  color: string;
  /** Màu nền nhạt (hex). */
  tint: string;
  /** Tên màu tiếng Việt cho trình đọc màn hình / tooltip. */
  label: string;
}

/** Bảng màu cho không gian mới: màu chính, màu nền nhạt, tên màu. */
export const SPACE_PALETTE: readonly SpacePaletteEntry[] = [
  { color: "#8B73D5", tint: "#F0ECFA", label: "Tím" },
  { color: "#4C9C86", tint: "#E9F4EF", label: "Xanh lá" },
  { color: "#D6A243", tint: "#FCF4E2", label: "Vàng" },
  { color: "#598FD0", tint: "#EBF2FC", label: "Xanh dương" },
  { color: "#D0708A", tint: "#FBEDF1", label: "Hồng" },
];

/** Id icon của không gian (giao diện tự ánh xạ id → icon). Phần tử đầu là mặc định. */
export const SPACE_ICONS = [
  "folder",
  "briefcase",
  "book",
  "graduation",
  "home",
  "heart",
  "code",
  "palette",
  "shopping",
  "wrench",
] as const;

export const DEFAULT_SPACE_ICON = SPACE_ICONS[0];

export const SPACE_ICON_LABEL: Record<SpaceIcon, string> = {
  folder: "Thư mục",
  briefcase: "Công việc",
  book: "Sách",
  graduation: "Học tập",
  home: "Gia đình",
  heart: "Sức khoẻ",
  code: "Lập trình",
  palette: "Sáng tạo",
  shopping: "Mua sắm",
  wrench: "Kỹ thuật",
};

/** Màu nền nhạt tương ứng màu chính; màu ngoài bảng dùng màu nền của màu đầu tiên. */
export function tintForColor(color: string): string {
  const match = SPACE_PALETTE.find((entry) => entry.color.toLowerCase() === color.toLowerCase());
  return (match ?? SPACE_PALETTE[0]).tint;
}

/**
 * Câu thông báo theo mã `?drive=` (T011 / T012; mã ở `DRIVE_NOTICE_CODE`, `shared/utils/drive-notice.ts`).
 *
 * Ba câu cuối nói "quyền Google" chứ không nêu tên Drive: từ T020 người chỉ cấp `calendar.readonly`
 * cũng ngắt kết nối được, và một câu ghi cứng "Google Drive" sẽ khiến họ tưởng nhắc tới quyền mình
 * chưa từng cấp. Nguy nhất ở `disconnectedLocal`, nơi câu này là thứ duy nhất dẫn họ ra trang
 * Google để gỡ phần đồng ý còn treo.
 */
export const DRIVE_NOTICE_LABEL = {
  wrongAccount: "Bạn đã chọn tài khoản Google khác với tài khoản đang đăng nhập. Hãy chọn đúng tài khoản.",
  disconnected: "Đã thu hồi quyền Google của Taskeo.",
  disconnectFailed: "Không thu hồi được quyền Google. Hãy thử lại.",
  disconnectedLocal:
    "Đã xoá kết nối Google khỏi Taskeo, nhưng quyền ở Google vẫn còn. Hãy gỡ quyền Taskeo ở trang Tài khoản Google (Bảo mật → Ứng dụng bên thứ ba).",
} as const;

/** Câu báo ở /login khi lượt đăng nhập Google không thành (`modules/auth/services/login-error.ts`). */
export const LOGIN_ERROR_LABEL = {
  cancelled: "Chưa đăng nhập được: bạn đã huỷ ở Google hoặc Google báo lỗi. Hãy thử lại khi sẵn sàng.",
  denied: "Không đăng nhập được bằng tài khoản Google này. Hãy thử lại hoặc chọn tài khoản khác.",
  notLinked: "Tài khoản Google này đã gắn với một người dùng khác của Taskeo. Hãy chọn tài khoản khác.",
  generic: "Đăng nhập không thành công. Hãy thử lại sau giây lát.",
} as const;

/**
 * Tiêu đề tab (`<title>`) của các trang không tự dựng tiêu đề từ tham số; đuôi "· Taskeo" do
 * `title.template` của root layout thêm. `/docs` và `/calendar` tự dựng từ `?type=` / `?view=`.
 */
/** Tên mục "không lọc theo loại" của trang /docs: nhãn ở sidebar và tiêu đề tab. */
export const DOCS_LIBRARY_LABEL = "Kho lưu trữ";

export const PAGE_TITLE = {
  overview: "Tổng quan",
  tasks: "Công việc",
  spaces: "Không gian",
  space: "Không gian",
  project: "Dự án",
  login: "Đăng nhập",
  notFound: "Không tìm thấy trang",
} as const;

/** Tiêu đề nhóm trong chuông thông báo hạn chót (T094). */
export const NOTIFICATION_GROUP_LABEL = {
  overdue: "Quá hạn",
  today: "Hạn hôm nay",
  tomorrow: "Hạn ngày mai",
} as const;
