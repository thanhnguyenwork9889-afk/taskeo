"use client";

import { Suspense } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useUI, useViewer } from "@/components/layout/ui-context";
import { ProgressBar } from "@/components/ui/progress-bar";
import { addDays } from "@/domain/dates";
import { completionsByDay, summarizeTasks, type DailyCount, type TaskSummary } from "@/domain/stats";
import { useWorkspace } from "@/store/workspace-store";
import { card, cx } from "@/components/ui/styles";
import { ACTIVITY_CARD_ACTIVITY_LIMIT } from "./activity-card-query";
import { activityWindowComplete } from "./activity-card-state";
import { ActivityCardError, ActivityCardSkeleton } from "./activity-card-states";
import { useActivityCard } from "./use-activity-card";

const BRAND = "#7960CE";
const AXIS = "#667085";

/** Số ngày của biểu đồ. `stats.ts` không export hằng số này nên truyền tường minh để cửa sổ dùng tính
 * `activityWindowComplete` luôn khớp với cửa sổ `completionsByDay` thật sự vẽ. */
const HISTORY_DAYS = 7;

/**
 * Thẻ "Hoạt động của tôi": chế độ demo tính số liệu từ store demo trong localStorage, chế độ
 * configured lấy số liệu thật từ `GET /api/tasks` + `GET /api/activities`.
 * Phần thân gọi `useViewer()` nên phải nằm trong `<Suspense>` riêng (trang Tổng quan không bọc sẵn),
 * cùng cách `today-calendar.tsx` làm.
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

function ActivityCardBody() {
  const { isDemo } = useViewer();
  return isDemo ? <DemoActivity /> : <ApiActivity />;
}

/** Chế độ demo: số liệu từ store demo, không gọi API, có dòng chân nói rõ đây là dữ liệu mẫu. */
function DemoActivity() {
  const { tasks, activities } = useWorkspace();
  const { today } = useUI();
  return (
    <>
      <ActivityBody
        summary={summarizeTasks(tasks, today)}
        history={completionsByDay(activities, tasks, today, HISTORY_DAYS)}
        windowComplete
      />
      <p className="mt-auto pt-5 text-xs text-muted">Dữ liệu mẫu · Chưa nối dữ liệu thật</p>
    </>
  );
}

/** Chế độ configured: số liệu thật từ API, kèm khung chờ và khối lỗi riêng. */
function ApiActivity() {
  const { state, tasks, activities, limit, error, retry, retrying } = useActivityCard();
  const { today } = useUI();
  if (state === "loading") return <ActivityCardSkeleton />;
  if (state === "error") return <ActivityCardError onRetry={retry} retrying={retrying} error={error} />;
  // Cửa sổ của `completionsByDay` gồm cả hôm nay, nên ngày đầu là `today - (HISTORY_DAYS - 1)`.
  const windowStart = addDays(today, -(HISTORY_DAYS - 1));
  return (
    <ActivityBody
      summary={summarizeTasks(tasks, today)}
      history={completionsByDay(activities, tasks, today, HISTORY_DAYS)}
      windowComplete={activityWindowComplete(activities, limit, windowStart)}
    />
  );
}

interface ActivityBodyProps {
  summary: TaskSummary;
  history: DailyCount[];
  /** `false` khi trần `limit` có thể đã cắt mất hoạt động ở đầu cửa sổ → hiện chú thích mờ. */
  windowComplete: boolean;
}

/** Phần trình bày dùng chung cho cả hai chế độ: nhận số liệu đã tính sẵn, không gọi hook dữ liệu. */
function ActivityBody({ summary, history, windowComplete }: ActivityBodyProps) {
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
      <h3 className="mb-2 mt-5 text-sm font-medium">Hoàn thành 7 ngày qua</h3>
      <div className="h-36 w-full" role="img" aria-label={`Số công việc hoàn thành 7 ngày qua: ${history.map((d) => `${d.label} ${d.count}`).join(", ")}`}>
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
      {!windowComplete && (
        <p className="mt-2 text-xs text-muted">Chỉ tính {ACTIVITY_CARD_ACTIVITY_LIMIT} hoạt động gần nhất</p>
      )}
    </>
  );
}
