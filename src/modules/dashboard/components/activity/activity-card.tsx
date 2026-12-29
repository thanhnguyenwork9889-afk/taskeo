"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useUI } from "@/shared/components/layout/ui-context";
import {
  COMPLETION_HISTORY_DAYS,
  completionsByDay,
  completionsByDayFromDoneIds,
  type DailyCount,
} from "../../services/activity/stats";
import { useWorkspace } from "@/modules/workspace";
import { activityWindowComplete } from "../../services/activity/activity-card-state";
import { ActivityCardError, ActivityCardSkeleton, ActivityChartSkeleton, ActivityChartUnavailable } from "./activity-card-states";
import { useActivityCard } from "../../hooks/use-activity-card";

/** Tải riêng để recharts không nằm trong JS đầu của trang; khung cao cố định bên ngoài giữ chỗ. */
const ActivityChart = dynamic(
  // Bắt lỗi tại đây: để ném ra thì mất mạng hay deploy mới (chunk cũ 404) làm sập cả trang.
  () => import("./activity-chart").then((module) => module.ActivityChart, () => ActivityChartUnavailable),
  { ssr: false, loading: ActivityChartSkeleton },
);

/**
 * Số việc xong 7 ngày qua: chế độ demo tính từ store demo trong localStorage, chế độ configured lấy số liệu
 * thật từ `GET /api/tasks/stats` + `GET /api/activities`.
 */
export function ActivityCard() {
  return (
    <section className="flex min-w-0 flex-col">
      <h2 className="text-base font-semibold">Đã xong {COMPLETION_HISTORY_DAYS} ngày qua</h2>
      <Suspense fallback={<ActivityCardSkeleton />}>
        <ActivityCardBody />
      </Suspense>
    </section>
  );
}

/**
 * Gọi `useActivityCard()` vô điều kiện rồi rẽ theo `state`: có vậy `enabled: !isDemo` trong
 * `activity-card-query.ts` mới là thứ thật sự chặn request ở chế độ demo.
 */
function ActivityCardBody() {
  const { state, stats, activities, limit, error, retry, retrying } = useActivityCard();
  const { today } = useUI();
  if (state === "demo") return <DemoActivity />;
  if (state === "loading") return <ActivityCardSkeleton />;
  if (state === "error" || stats === null) return <ActivityCardError onRetry={retry} retrying={retrying} error={error} />;
  // Danh sách đã được tải từ đầu cửa sổ (`from`), nên chỉ cần biết có chạm trần hay không.
  const complete = activityWindowComplete(activities, limit);
  return (
    <ActivityBody
      history={completionsByDayFromDoneIds(activities, new Set(stats.recentDoneTaskIds), today, COMPLETION_HISTORY_DAYS)}
      truncatedAtLimit={complete ? null : limit}
    />
  );
}

/**
 * Chế độ demo: số liệu từ store demo, không gọi API, có dòng chân nói rõ đây là dữ liệu mẫu. Là nơi duy nhất
 * gọi `useWorkspace()`: chế độ configured không được đọc localStorage.
 */
function DemoActivity() {
  const { tasks, activities } = useWorkspace();
  const { today } = useUI();
  return (
    <>
      <ActivityBody history={completionsByDay(activities, tasks, today, COMPLETION_HISTORY_DAYS)} truncatedAtLimit={null} />
      <p className="pt-3 text-xs text-muted">Dữ liệu mẫu · Chế độ demo</p>
    </>
  );
}

interface ActivityBodyProps {
  history: DailyCount[];
  /** Trần hoạt động đã có thể cắt mất đầu cửa sổ → in đúng con số đó trong chú thích mờ. */
  truncatedAtLimit: number | null;
}

/** Phần trình bày dùng chung cho cả hai chế độ: nhận số liệu đã tính sẵn, không gọi hook dữ liệu. */
function ActivityBody({ history, truncatedAtLimit }: ActivityBodyProps) {
  const total = history.reduce((sum, day) => sum + day.count, 0);
  return (
    <>
      <p className="mt-1 text-sm text-muted">{total} việc</p>
      <div className="mt-2 h-36 w-full" role="img" aria-label={`Số công việc hoàn thành ${COMPLETION_HISTORY_DAYS} ngày qua: ${history.map((d) => `${d.label} ${d.count}`).join(", ")}`}>
        <ActivityChart history={history} />
      </div>
      {truncatedAtLimit !== null && (
        <p className="mt-2 text-xs text-muted">Chỉ tính {truncatedAtLimit} hoạt động gần nhất</p>
      )}
    </>
  );
}
