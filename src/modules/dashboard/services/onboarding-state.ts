// Phần thuần của thẻ "Bắt đầu nhanh" ở trang Tổng quan (T092): khoá lưu trạng thái ẩn, các bước kiểm được
// từ dữ liệu workspace, và các mẹo tĩnh. Không phụ thuộc React / DOM nên test được ở node.

/** Khoá localStorage: có giá trị "1" nghĩa là người dùng đã ẩn thẻ hướng dẫn trên trình duyệt này. */
export const ONBOARDING_DISMISSED_KEY = "taskeo:onboarding-dismissed";

export type OnboardingStepId = "space" | "task";

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  hint: string;
  /** Nhãn nút khi bước chưa làm. */
  action: string;
  done: boolean;
}

export interface OnboardingCounts {
  spaces: number;
  tasks: number;
}

/** Hai bước đầu tiên của một workspace mới; `done` suy từ số không gian / công việc đang có. */
export function onboardingSteps({ spaces, tasks }: OnboardingCounts): OnboardingStep[] {
  return [
    {
      id: "space",
      title: "Tạo không gian đầu tiên",
      hint: "Không gian gom dự án, công việc và tài liệu của một mảng (công việc, học tập, cá nhân…).",
      action: "Tạo không gian",
      done: spaces > 0,
    },
    {
      id: "task",
      title: "Thêm công việc đầu tiên",
      hint: "Đặt hạn chót để công việc hiện ở lịch và thẻ Công việc của tôi.",
      action: "Thêm công việc",
      done: tasks > 0,
    },
  ];
}

export function completedSteps(steps: readonly OnboardingStep[]): number {
  return steps.filter((step) => step.done).length;
}

/** Mẹo ngắn dưới danh sách bước (không có trạng thái hoàn thành). */
export const ONBOARDING_TIPS: readonly string[] = [
  "Nhấn Ctrl + K (hoặc nút tìm kiếm ở thanh trên) để tìm nhanh công việc, dự án và tài liệu.",
  "Ở Kho lưu trữ, tạo Google Doc / Sheet / Slide hoặc gắn file có sẵn từ Drive vào đúng không gian.",
  "Bật \"Đẩy hạn chót lên Google Calendar\" trong chi tiết công việc để thấy hạn ở lịch Google.",
];
