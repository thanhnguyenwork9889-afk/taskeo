"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyCount } from "../../services/activity/stats";

const BRAND = "#7960CE";
const AXIS = "#667085";

export function ActivityChart({ history }: { history: DailyCount[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
        <CartesianGrid stroke="#EDEAF2" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} />
        <Tooltip formatter={(value) => [`${value} việc`, "Hoàn thành"]} />
        <Area type="monotone" dataKey="count" stroke={BRAND} strokeWidth={2.5} fill="#F2EDFB" dot={{ r: 3, fill: BRAND, stroke: "white", strokeWidth: 1.5 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
