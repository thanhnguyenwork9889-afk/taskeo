"use client";

import { Check, Lightbulb, X } from "lucide-react";
import { useWorkspace } from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { card, control, cx, primaryButton } from "@/shared/components/ui/styles";
import { useOnboardingDismissed } from "../hooks/use-onboarding-dismissed";
import { completedSteps, ONBOARDING_TIPS, onboardingSteps, type OnboardingStep } from "../services/onboarding-state";

/**
 * Thẻ "Bắt đầu nhanh" cho người dùng mới (T092): hai bước đầu (không gian, công việc) tự đánh dấu xong theo
 * dữ liệu workspace, vài mẹo, và nút "Ẩn hướng dẫn" nhớ ở localStorage của trình duyệt. Chỉ hiện sau khi trình
 * duyệt đọc được trạng thái ẩn (xem `useOnboardingDismissed`), nên không nháy ở lượt render server.
 */
export function OnboardingCard() {
  const [dismissed, dismiss] = useOnboardingDismissed();
  if (dismissed) return null;
  return <OnboardingBody onDismiss={dismiss} />;
}

function OnboardingBody({ onDismiss }: { onDismiss: () => void }) {
  const { spaces, tasks } = useWorkspace();
  const { openCreate } = useUI();
  const steps = onboardingSteps({ spaces: spaces.length, tasks: tasks.length });
  const done = completedSteps(steps);
  const allDone = done === steps.length;
  const open = (step: OnboardingStep) => openCreate(step.id === "space" ? { kind: "space" } : { kind: "task" });

  return (
    <section aria-label="Bắt đầu nhanh" className={cx(card, "relative border-[#DDD5ED] bg-brand-faint p-5")}>
      <button type="button" onClick={onDismiss} aria-label="Ẩn hướng dẫn" title="Ẩn hướng dẫn" className={cx(control, "absolute right-2 top-2 flex w-11 items-center justify-center text-muted hover:bg-white")}>
        <X className="h-4 w-4" aria-hidden />
      </button>
      <h2 className="pr-10 text-lg font-semibold">{allDone ? "Bạn đã sẵn sàng" : "Bắt đầu nhanh"}</h2>
      <p className="mt-1 text-sm text-muted">
        {allDone ? "Hai bước đầu đã xong. Còn vài mẹo dưới đây; ẩn thẻ này khi bạn không cần nữa." : `Hoàn thành ${done}/${steps.length} bước để làm quen với Taskeo.`}
      </p>
      <ol className="mt-4 grid gap-3 md:grid-cols-2">
        {steps.map((step) => (
          <li key={step.id} className={cx(card, "flex items-start gap-3 p-4")}>
            <span
              aria-hidden
              className={cx("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", step.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-[#C9BFE0] bg-white")}
            >
              {step.done && <Check className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cx("text-sm font-medium", step.done && "text-muted line-through")}>
                {step.title}
                {step.done && <span className="sr-only"> (đã xong)</span>}
              </p>
              <p className="mt-1 text-xs text-muted">{step.hint}</p>
              {!step.done && (
                <button type="button" onClick={() => open(step)} className={cx(primaryButton, "mt-3")}>
                  {step.action}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <ul className="mt-4 space-y-2">
        {ONBOARDING_TIPS.map((tip) => (
          <li key={tip} className="flex items-start gap-2 text-sm text-[#4D3F63]">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            {tip}
          </li>
        ))}
      </ul>
    </section>
  );
}
