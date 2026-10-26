import { useEffect, useState } from "react";
import { getOffenders } from "../api/client";
import { TYPE_LABELS, timeAgo, classNames } from "../utils";
import { socket } from "../api/socket";

const BAR = { habitual: "bg-signal-red", high: "bg-signal-amber", watch: "bg-signal-cyan", low: "bg-slate-400" };
const TEXT = { habitual: "text-signal-red", high: "text-signal-amber", watch: "text-signal-cyan", low: "text-slate-300" };

export default function OffenderTable() {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let alive = true;
    let timer;
    const load = () => getOffenders(8).then((d) => alive && setRows(d)).catch(() => alive && setRows([]));
    load();
    // Refresh (debounced) when new violations arrive.
    const onNew = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 3000);
    };
    socket.on("violation:new", onNew);
    return () => {
      alive = false;
      clearTimeout(timer);
      socket.off("violation:new", onNew);
    };
  }, []);

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Repeat Offenders</h3>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-400">Risk score</span>
      </div>
      <p className="mb-4 text-[11px] text-slate-500">
        Ranked by severity and recency of confirmed or pending violations (dismissed ones are ignored).
      </p>

      {rows === null && <div className="py-6 text-center text-xs text-slate-500">Loading…</div>}
      {rows && rows.length === 0 && (
        <div className="py-6 text-center text-xs text-slate-500">No repeat offenders yet.</div>
      )}

      <div className="space-y-2.5">
        {rows?.map((o) => (
          <div key={o.plate} className="rounded-lg border border-white/5 bg-ink-800/60 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-sm font-semibold text-slate-100">{o.plate}</div>
                <div className="truncate text-[11px] text-slate-500">
                  {o.vehicleType} · {o.count} violations · {o.types.map((t) => TYPE_LABELS[t] || t).slice(0, 2).join(", ")}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={classNames("font-mono text-lg font-bold leading-none", TEXT[o.level])}>{o.score}</div>
                <div className={classNames("text-[10px] font-semibold capitalize", TEXT[o.level])}>{o.level}</div>
              </div>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
              <div className={classNames("h-full rounded-full", BAR[o.level])} style={{ width: `${o.score}%` }} />
            </div>
            <div className="mt-1.5 text-[10px] text-slate-600">last seen {timeAgo(o.lastSeen)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
