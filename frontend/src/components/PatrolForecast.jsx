import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { getPatrolForecast } from "../api/client";
import { TYPE_LABELS, classNames } from "../utils";

const LEVEL_STYLES = {
  severe: "bg-signal-red/15 text-signal-red ring-signal-red/30",
  high: "bg-signal-amber/15 text-signal-amber ring-signal-amber/30",
  moderate: "bg-signal-cyan/15 text-signal-cyan ring-signal-cyan/30",
};

export default function PatrolForecast() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      getPatrolForecast()
        .then((d) => alive && (setData(d), setError(false)))
        .catch(() => alive && setError(true));
    load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const recs = data?.recommendations || [];

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Patrol Recommendations</h3>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-400">Next 6 hours</span>
      </div>
      <p className="mb-4 text-[11px] text-slate-500">
        Predicted from the hour-of-day pattern of the last {data?.daysObserved ?? "–"} days.
      </p>

      {error && <div className="text-xs text-signal-red">Could not load forecast.</div>}
      {!error && data && recs.length === 0 && (
        <div className="py-6 text-center text-xs text-slate-500">Not enough history yet to forecast.</div>
      )}

      <div className="space-y-2.5">
        {recs.map((r) => (
          <div
            key={`${r.cameraId}-${r.hour}`}
            className="flex items-center gap-3 rounded-lg border border-white/5 bg-ink-800/60 px-3 py-2.5"
          >
            <div className="w-14 shrink-0 text-center">
              <div className="font-mono text-sm font-semibold text-slate-100">{r.label}</div>
              {r.isNow && <div className="text-[9px] font-semibold uppercase tracking-wide text-signal-green">now</div>}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-slate-200">{r.name}</div>
              <div className="truncate text-[11px] text-slate-500">
                ~{r.expected}/hr expected{r.topType ? ` · mostly ${TYPE_LABELS[r.topType] || r.topType}` : ""}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={classNames("rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ring-1", LEVEL_STYLES[r.level])}>
                {r.level}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-slate-400">
                <Users size={11} /> {r.officers} officer{r.officers === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
