import { useEffect, useState } from "react";
import { Cpu, Loader2 } from "lucide-react";
import { classNames } from "../utils";

export default function AiDetectionToggle({ engine, enabled, setEnabled }) {
  const [status, setStatus] = useState(engine.status);
  useEffect(() => engine.subscribe(setStatus), [engine]);

  const label =
    !enabled
      ? "AI detection off"
      : status.state === "loading"
        ? "Loading AI model…"
        : status.state === "error"
          ? "AI model failed"
          : `AI detecting · ${status.detections} found`;

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => setEnabled(!enabled)}
        title={status.message || "Run real-time detection on the camera videos in this browser"}
        className={classNames(
          "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition-colors",
          !enabled
            ? "bg-white/5 text-slate-400 ring-white/10 hover:bg-white/10"
            : status.state === "error"
              ? "bg-signal-red/10 text-signal-red ring-signal-red/25"
              : "bg-signal-cyan/10 text-signal-cyan ring-signal-cyan/25"
        )}
      >
        {enabled && status.state === "loading" ? <Loader2 size={12} className="animate-spin" /> : <Cpu size={12} />}
        {label}
      </button>
      {enabled && (
        <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Analyse one camera at lower resolution, no clip recording: smoothest on slow computers">
          <input type="checkbox" checked={!!status.light} onChange={(e) => engine.setLightMode(e.target.checked)} />
          Light mode
        </label>
      )}
      {enabled && (
        <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Analysing fewer cameras at once keeps the page smooth">
          Analyse
          <select
            defaultValue={engine.maxCameras}
            onChange={(e) => engine.setMaxCameras(Number(e.target.value))}
            className="rounded bg-ink-800 px-1 py-0.5 text-slate-300 ring-1 ring-white/10"
          >
            <option value={1}>1 camera</option>
            <option value={2}>2 cameras</option>
            <option value={3}>3 cameras</option>
            <option value={0}>all (slow)</option>
          </select>
        </label>
      )}
      {enabled && status.state === "running" && (
        <span
          className={status.helmet === "ready" ? "text-[10px] text-signal-green" : "text-[10px] text-slate-500"}
          title={status.helmet === "ready" ? "Helmet classifier loaded" : "Put your trained model in frontend/public/models/helmet/ (see README)"}
        >
          Helmet: {status.helmet === "ready" ? "on" : status.helmet === "missing" ? "no model installed" : "checking…"}
        </span>
      )}
      {enabled && status.state === "running" && status.message && (
        <span className="text-[10px] text-signal-amber">{status.message}</span>
      )}
      {enabled && status.state === "running" && status.checksPerSec > 0 && (
        <span className="hidden text-[10px] text-slate-500 sm:inline">{status.checksPerSec} checks/s across cameras</span>
      )}
    </div>
  );
}
