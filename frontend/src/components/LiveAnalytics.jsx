import { useEffect, useState, useSyncExternalStore } from "react";
import { subscribe, getSnapshot } from "../liveStore";
import { TYPE_LABELS, classNames } from "../utils";

const DOT = { low: "bg-signal-green", medium: "bg-signal-cyan", high: "bg-signal-amber", severe: "bg-signal-red" };
const SEV = { critical: "text-signal-red", high: "text-signal-amber", medium: "text-signal-cyan", low: "text-slate-400" };

function Sparkline({ points }) {
  if (points.length < 2) return <div className="h-8 text-[10px] text-slate-600">collecting…</div>;
  const max = Math.max(4, ...points.map((p) => p.v));
  const W = 120;
  const H = 32;
  const step = W / (points.length - 1);
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(H - 2 - (p.v / max) * (H - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-full" preserveAspectRatio="none">
      <path d={`${d} L${W},${H} L0,${H} Z`} fill="rgba(62,214,208,0.12)" />
      <path d={d} fill="none" stroke="#3ED6D0" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function LiveAnalytics() {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);

  const cams = Object.entries(snap.cameras);
  const fresh = cams.filter(([, c]) => now - c.last < 15000);
  const vehiclesNow = fresh.reduce((n, [, c]) => n + (c.points.at(-1)?.v || 0), 0);
  const last5 = snap.violationTimes.filter((t) => now - t < 300000).length;
  const lastHour = snap.violationTimes.filter((t) => now - t < 3600000).length;
  const live = fresh.length > 0;

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Live analytics</h3>
        <span className={classNames("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1", live ? "bg-signal-green/10 text-signal-green ring-signal-green/25" : "bg-white/5 text-slate-400 ring-white/10")}>
          <span className={classNames("h-1.5 w-1.5 rounded-full", live ? "animate-pulse bg-signal-green" : "bg-slate-500")} />
          {live ? "Receiving live data" : "Waiting for live data"}
        </span>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          ["Vehicles in view now", vehiclesNow],
          ["Violations, last 5 min", last5],
          ["Violations, last hour", lastHour],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-white/5 bg-ink-800/60 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-100">{value}</div>
          </div>
        ))}
      </div>

      {cams.length === 0 ? (
        <p className="rounded-lg border border-white/5 bg-ink-800/40 p-4 text-xs text-slate-500">
          No live data yet. Turn on AI detection (officer or admin) and let a camera play: counts, congestion and alerts
          appear here within seconds, on every open dashboard.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cams.map(([id, c]) => {
            const age = Math.round((now - c.last) / 1000);
            return (
              <div key={id} className="rounded-lg border border-white/5 bg-ink-800/60 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-200">{c.name}</div>
                    <div className="font-mono text-[10px] text-slate-500">{id}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-bold leading-none text-slate-100">{c.points.at(-1)?.v ?? 0}</div>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] capitalize text-slate-400">
                      <span className={classNames("h-1.5 w-1.5 rounded-full", DOT[c.congestion] || "bg-slate-500")} />
                      {c.congestion}
                    </div>
                  </div>
                </div>
                <Sparkline points={c.points} />
                <div className="mt-1 text-[10px] text-slate-600">{age < 15 ? "live" : `${age}s ago`} · vehicles in view over time</div>
              </div>
            );
          })}
        </div>
      )}

      {snap.events.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Latest events</div>
          <ul className="space-y-1">
            {snap.events.slice(0, 6).map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex items-center gap-2 text-xs">
                <span className="w-14 shrink-0 font-mono text-[10px] text-slate-600">{new Date(e.at).toLocaleTimeString("en-IN", { hour12: false })}</span>
                <span className={classNames("font-medium", SEV[e.severity] || "text-slate-300")}>{TYPE_LABELS[e.type] || e.type}</span>
                <span className="truncate text-slate-500">{e.camera}{e.plate ? ` · ${e.plate}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
