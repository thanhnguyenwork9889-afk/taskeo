"use client";

import { Suspense } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useUI } from "@/shared/components/layout/ui-context";
import { ProgressBar } from "@/shared/components/ui/progress-bar";
import {
  COMPLETION_HISTORY_DAYS,
  completionsByDay,
  completionsByDayFromDoneIds,
  summarizeTasks,
  summaryFromCounts,
  type DailyCount,
  type TaskSummary,
} from "../services/stats";
import { useWorkspace } from "@/modules/workspace";
import { card, cx } from "@/shared/components/ui/styles";
import { activityWindowComplete } from "../services/activity-card-state";
import { ActivityCardError, ActivityCardSkeleton } from "./activity-card-states";
import { useActivityCard } from "../hooks/use-activity-card";

const BRAND = "#7960CE";
const AXIS = "#667085";

/**
 * Thẻ "Hoạt động của tôi": chế độ demo tính số liệu từ store demo trong localStorage, chế độ
 * configured lấy số liệu thật từ `GET /api/tasks/stats` + `GET /api/activities`.
 * Phần thân gọi `useViewer()` (qua `useActivityCard`) nên phải nằm trong `<Suspense>` riêng
 * (trang Tổng quan không bọc sẵn), cùng cách `today-calendar.tsx` làm.
 */
export function ActivityCard() {
  return (
    <section className={cx(card, "flex flex-col p-5 md:col-span-2 xl:col-span-1")}>
      <h2 className="mb-5 text-lg font-semibold">Hoạt động của tôi</h2>
      <Suspense fallback={<ActivityCardSkeleton />}>
        <ActivityCardBody />
      </Suspense>
    </section>
  );
}

/**
 * Gọi `useActivityCard()` **vô điều kiện** rồi rẽ theo `state` (khuôn `TodayCalendarBody` của T020):
 * có vậy `enabled: !isDemo` trong `activity-card-query.ts` mới là thứ thật sự chặn request ở chế độ
 * demo. Rẽ nhánh component trước khi gọi hook thì hook không bao giờ mount và `enabled` thành code chết.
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
      summary={summaryFromCounts(stats)}
      history={completionsByDayFromDoneIds(activities, new Set(stats.recentDoneTaskIds), today, COMPLETION_HISTORY_DAYS)}
      truncatedAtLimit={complete ? null : limit}
    />
  );
}

/**
 * Chế độ demo: số liệu từ store demo, không gọi API, có dòng chân nói rõ đây là dữ liệu mẫu.
 * Là nơi **duy nhất** gọi `useWorkspace()`: chế độ configured không được đọc localStorage.
 */
function DemoActivity() {
  const { tasks, activities } = useWorkspace();
  const { today } = useUI();
  return (
    <>
      <ActivityBody
        summary={summarizeTasks(tasks, today)}
        history={completionsByDay(activities, tasks, today, COMPLETION_HISTORY_DAYS)}
        truncatedAtLimit={null}
      />
      <p className="mt-auto pt-5 text-xs text-muted">Dữ liệu mẫu · Chế độ demo</p>
    </>
  );
}

interface ActivityBodyProps {
  summary: TaskSummary;
  history: DailyCount[];
  /**
   * Trần hoạt động đã có thể cắt mất đầu cửa sổ → in đúng con số đó trong chú thích mờ.
   * `null` khi cửa sổ đủ (luôn thế ở chế độ demo) → không hiện chú thích.
   */
  truncatedAtLimit: number | null;
}

/** Phần trình bày dùng chung cho cả hai chế độ: nhận số liệu đã tính sẵn, không gọi hook dữ liệu. */
function ActivityBody({ summary, history, truncatedAtLimit }: ActivityBodyProps) {
  const stats = [
    { label: "Hoàn thành", value: summary.done, style: "bg-emerald-50 text-emerald-700" },
    { label: "Chưa bắt đầu", value: summary.todo, style: "bg-slate-50 text-slate-600" },
    { label: "Đang tiến hành", value: summary.inProgress, style: "bg-blue-50 text-blue-700" },
    { label: "Quá hạn", value: summary.overdue, style: "bg-red-50 text-red-700" },
  ];

  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm">
          <strong className="text-xl font-semibold text-brand">{summary.percent}%</strong> hoàn thành
        </p>
        <span className="text-xs text-muted">
          {summary.done}/{summary.total} việc
        </span>
      </div>
      <div className="mb-5 mt-3">
        <ProgressBar label="Tỷ lệ hoàn thành" percent={summary.percent} />
        {summary.total === 0 && <p className="mt-2 text-xs text-muted">Chưa có công việc nào</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className={cx("rounded-lg px-3 py-2.5", stat.style)}>
            <span className="text-lg font-semibold">{stat.value}</span>
            <p className="mt-1 text-xs text-muted">{stat.label}</p>
          </div>
        ))}
      </div>
      <h3 className="mb-2 mt-5 text-sm font-medium">Hoàn thành {COMPLETION_HISTORY_DAYS} ngày qua</h3>
      <div className="h-36 w-full" role="img" aria-label={`Số công việc hoàn thành ${COMPLETION_HISTORY_DAYS} ngày qua: ${history.map((d) => `${d.label} ${d.count}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
            <CartesianGrid stroke="#EDEAF2" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} />
            <Tooltip formatter={(value) => [`${value} việc`, "Hoàn thành"]} />
            <Area type="monotone" dataKey="count" stroke={BRAND} strokeWidth={2.5} fill="#F2EDFB" dot={{ r: 3, fill: BRAND, stroke: "white", strokeWidth: 1.5 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {truncatedAtLimit !== null && (
        <p className="mt-2 text-xs text-muted">Chỉ tính {truncatedAtLimit} hoạt động gần nhất</p>
      )}
    </>
  );
}
