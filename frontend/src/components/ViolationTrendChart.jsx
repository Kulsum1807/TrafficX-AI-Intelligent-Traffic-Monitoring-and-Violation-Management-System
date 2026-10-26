import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function ViolationTrendChart({ data }) {
  const formatted = data.map((d) => ({
    ...d,
    label: new Date(d.hour + ":00").toLocaleTimeString("en-IN", { hour: "numeric" }),
  }));

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Violation Trends</h3>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-400">
          Last 24 Hours
        </span>
      </div>

      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={formatted} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="violationFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F2A93B" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#F2A93B" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "#8092AC", fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: "#8092AC", fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              background: "#101828",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 8,
              fontSize: 12,
            }}
            labelStyle={{ color: "#E7ECF5" }}
          />
          <Area type="monotone" dataKey="count" stroke="#F2A93B" strokeWidth={2} fill="url(#violationFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
