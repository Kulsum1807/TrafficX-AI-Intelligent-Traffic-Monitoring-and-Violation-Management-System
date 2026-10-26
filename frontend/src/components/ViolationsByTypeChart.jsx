import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { TYPE_LABELS } from "../utils";

const COLORS = ["#EF5B5B", "#F2A93B", "#3ED6D0", "#43C98F", "#8B7FE0", "#E07FB0", "#7FA8E0", "#C9A24B"];

export default function ViolationsByTypeChart({ data }) {
  const formatted = data.map((d) => ({
    name: TYPE_LABELS[d.type] || d.type,
    count: d.count,
  }));

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <h3 className="mb-4 text-sm font-semibold text-slate-100">Violations by Type</h3>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={formatted} layout="vertical" margin={{ left: 10, right: 20 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" horizontal={false} />
          <XAxis type="number" tick={{ fill: "#8092AC", fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={140}
            tick={{ fill: "#C3CCDB", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "#101828",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 8,
              fontSize: 12,
            }}
            cursor={{ fill: "rgba(255,255,255,0.03)" }}
          />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={14}>
            {formatted.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
