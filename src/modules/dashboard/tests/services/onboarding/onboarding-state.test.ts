import { describe, expect, it } from "vitest";
import { completedSteps, ONBOARDING_DISMISSED_KEY, ONBOARDING_TIPS, onboardingSteps } from "../../../services/onboarding/onboarding-state";

describe("onboardingSteps", () => {
  it("workspace trống → hai bước chưa xong, theo thứ tự không gian rồi công việc", () => {
    const steps = onboardingSteps({ spaces: 0, tasks: 0 });
    expect(steps.map((step) => [step.id, step.done])).toEqual([
      ["space", false],
      ["task", false],
    ]);
    expect(completedSteps(steps)).toBe(0);
  });

  it("có không gian, chưa có công việc → chỉ bước không gian xong", () => {
    const steps = onboardingSteps({ spaces: 2, tasks: 0 });
    expect(steps.map((step) => step.done)).toEqual([true, false]);
    expect(completedSteps(steps)).toBe(1);
  });

  it("có công việc nhưng không có không gian → bước công việc vẫn xong (hai bước độc lập)", () => {
    expect(onboardingSteps({ spaces: 0, tasks: 3 }).map((step) => step.done)).toEqual([false, true]);
  });

  it("đủ cả hai → 2/2", () => {
    expect(completedSteps(onboardingSteps({ spaces: 1, tasks: 1 }))).toBe(2);
  });

  it("mỗi bước có tiêu đề, gợi ý và nhãn nút khác rỗng", () => {
    for (const step of onboardingSteps({ spaces: 0, tasks: 0 })) {
      expect(step.title.trim()).not.toBe("");
      expect(step.hint.trim()).not.toBe("");
      expect(step.action.trim()).not.toBe("");
    }
  });

  it("khoá lưu trạng thái ẩn có tiền tố taskeo và các mẹo không rỗng", () => {
    expect(ONBOARDING_DISMISSED_KEY).toBe("taskeo:onboarding-dismissed");
    expect(ONBOARDING_TIPS.length).toBeGreaterThan(0);
    for (const tip of ONBOARDING_TIPS) expect(tip.trim()).not.toBe("");
  });
});
