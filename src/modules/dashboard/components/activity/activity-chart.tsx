"use client";

import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis } from "recharts";
import type { DailyCount } from "../../services/activity/stats";

// Hex: recharts đặt thẳng vào thuộc tính SVG.
const TODAY_BAR = "#ff7a45";
const PAST_BAR = "#ffd3a8";
const AXIS = "#5e5f6e";

export function ActivityChart({ history }: { history: DailyCount[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={history} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fill: AXIS, fontSize: 12 }} />
        <Bar dataKey="count" radius={4} minPointSize={2} isAnimationActive={false}>
          <LabelList dataKey="count" position="top" fill={AXIS} fontSize={12} />
          {history.map((day, index) => (
            <Cell key={day.date} fill={index === history.length - 1 ? TODAY_BAR : PAST_BAR} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
