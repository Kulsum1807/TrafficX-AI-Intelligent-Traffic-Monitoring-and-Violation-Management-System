import { classNames } from "../utils";

export default function StatCard({ icon: Icon, label, value, trend, trendTone = "green", accent }) {
  const toneMap = {
    green: "text-signal-green",
    amber: "text-signal-amber",
    red: "text-signal-red",
    cyan: "text-signal-cyan",
  };

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-4 flex items-start justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
        <div
          className={classNames(
            "grid h-9 w-9 place-items-center rounded-lg",
            accent ? accent.bg : "bg-white/5"
          )}
        >
          <Icon size={16} className={accent ? accent.text : "text-slate-300"} />
        </div>
      </div>
      <div className="text-3xl font-bold tracking-tight text-slate-50">{value}</div>
      {trend && (
        <div className={classNames("mt-2 text-xs font-medium", toneMap[trendTone])}>{trend}</div>
      )}
    </div>
  );
}
