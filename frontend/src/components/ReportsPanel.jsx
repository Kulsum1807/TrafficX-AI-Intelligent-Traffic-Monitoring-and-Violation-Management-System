import { useEffect, useState, useCallback } from "react";
import { getReportSummary, getTimeHeatmap } from "../api/client";
import { mediaUrl } from "../auth";
import { TYPE_LABELS } from "../utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iso = (d) => d.toISOString().slice(0, 10);
const input = "rounded-md bg-ink-800 px-2.5 py-1.5 text-xs text-slate-200 ring-1 ring-white/10";

function Bars({ title, rows, label = (k) => k }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <h3 className="mb-3 text-sm font-semibold text-slate-100">{title}</h3>
      {rows.length === 0 && <div className="text-xs text-slate-500">No data</div>}
      <div className="space-y-2">
        {rows.slice(0, 8).map((r) => (
          <div key={r.key}>
            <div className="mb-0.5 flex justify-between text-xs">
              <span className="text-slate-300">{label(r.key)}</span>
              <span className="font-mono text-slate-500">{r.count}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
              <div className="h-full rounded-full bg-signal-cyan" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ReportsPanel({ cameras }) {
  const [f, setF] = useState({ from: iso(new Date(Date.now() - 6 * 86400000)), to: iso(new Date()), camera: "", type: "", status: "" });
  const [summary, setSummary] = useState(null);
  const [heat, setHeat] = useState(null);
  const [heatDays, setHeatDays] = useState(14);
  const [error, setError] = useState(null);

  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
  const load = useCallback(() => {
    setError(null);
    getReportSummary(params).then(setSummary).catch((e) => setError(e.response?.data?.error || e.message));
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    getTimeHeatmap({ days: heatDays, camera: f.camera || undefined }).then(setHeat).catch(() => setHeat(null));
  }, [heatDays, f.camera]);

  const qs = new URLSearchParams(params).toString();
  const link = (path) => mediaUrl(`/api/reports/${path}${qs ? `?${qs}` : ""}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Reports</h1>
        <p className="mt-1 text-sm text-slate-400">Filter, review the numbers, and export as CSV or PDF.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
        <label className="text-[11px] text-slate-500">From<br /><input type="date" className={input} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="text-[11px] text-slate-500">To<br /><input type="date" className={input} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label className="text-[11px] text-slate-500">Camera<br />
          <select className={input} value={f.camera} onChange={(e) => setF({ ...f, camera: e.target.value })}>
            <option value="">All</option>
            {cameras.map((c) => <option key={c.cameraId} value={c.cameraId}>{c.name}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-500">Type<br />
          <select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="">All</option>
            {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-500">Status<br />
          <select className={input} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="">All</option>
            <option value="pending_review">Pending review</option>
            <option value="verified">Verified</option>
            <option value="rejected">Dismissed</option>
          </select>
        </label>
        <div className="ml-auto flex gap-2">
          <a href={link("violations.csv")} className="rounded-md bg-signal-green/10 px-3 py-1.5 text-xs font-semibold text-signal-green ring-1 ring-signal-green/25 hover:bg-signal-green/20">Download CSV</a>
          <a href={link("summary.pdf")} target="_blank" rel="noreferrer" className="rounded-md bg-signal-cyan/10 px-3 py-1.5 text-xs font-semibold text-signal-cyan ring-1 ring-signal-cyan/25 hover:bg-signal-cyan/20">Download PDF</a>
        </div>
      </div>
      {error && <div className="text-xs text-signal-red">{error}</div>}

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ["Violations", summary.total],
              ["Verified", summary.byStatus.find((s) => s.key === "verified")?.count || 0],
              ["Pending review", summary.byStatus.find((s) => s.key === "pending_review")?.count || 0],
              ["Dismissed", summary.byStatus.find((s) => s.key === "rejected")?.count || 0],
            ].map(([l, v]) => (
              <div key={l} className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{l}</div>
                <div className="mt-2 font-mono text-3xl font-bold text-slate-100">{v}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Bars title="By violation type" rows={summary.byType} label={(k) => TYPE_LABELS[k] || k} />
            <Bars title="By camera" rows={summary.byCamera} />
          </div>
        </>
      )}

      <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">When violations happen</h3>
            <p className="text-[11px] text-slate-500">Weekday and hour, dismissed items excluded.</p>
          </div>
          <select className={input} value={heatDays} onChange={(e) => setHeatDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
        {!heat || heat.max === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">No violations in this period.</div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="mb-1 ml-9 grid grid-cols-24 gap-[2px] text-[9px] text-slate-600" style={{ gridTemplateColumns: "repeat(24, 1fr)" }}>
                {Array.from({ length: 24 }, (_, h) => <div key={h} className="text-center">{h % 3 === 0 ? h : ""}</div>)}
              </div>
              {heat.cells.map((row, d) => (
                <div key={d} className="mb-[2px] flex items-center gap-1">
                  <div className="w-8 text-[10px] text-slate-500">{DAYS[d]}</div>
                  <div className="grid flex-1 gap-[2px]" style={{ gridTemplateColumns: "repeat(24, 1fr)" }}>
                    {row.map((n, h) => (
                      <div
                        key={h}
                        title={`${DAYS[d]} ${String(h).padStart(2, "0")}:00 - ${n} violation${n === 1 ? "" : "s"}`}
                        className="aspect-square rounded-[3px]"
                        style={{ background: n ? `rgba(242,169,59,${0.15 + 0.85 * (n / heat.max)})` : "rgba(255,255,255,0.04)" }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {summary?.topOffenders?.length > 0 && (
        <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Top repeat offenders in this period</h3>
          <table className="w-full text-xs">
            <tbody>
              {summary.topOffenders.map((o) => (
                <tr key={o.plate} className="border-t border-white/5">
                  <td className="py-1.5 font-mono text-slate-200">{o.plate}</td>
                  <td className="text-slate-400">{o.count} violations</td>
                  <td className="text-right text-slate-300">risk {o.score} <span className="capitalize text-slate-500">({o.level})</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
