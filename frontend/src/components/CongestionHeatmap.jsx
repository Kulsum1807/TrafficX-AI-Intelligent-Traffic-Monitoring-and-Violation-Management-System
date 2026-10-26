import { classNames } from "../utils";

const BAR_COLOR = {
  low: "bg-signal-green",
  medium: "bg-signal-cyan",
  high: "bg-signal-amber",
  severe: "bg-signal-red",
};

const SCORE = { low: 1, medium: 2, high: 3, severe: 4 };

export default function CongestionHeatmap({ cameras }) {
  const max = 4;

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Traffic Congestion Heatmap</h3>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-400">
          Ahmedabad
        </span>
      </div>

      <div className="space-y-3">
        {cameras.map((cam) => {
          const pct = ((SCORE[cam.congestionLevel] || 1) / max) * 100;
          return (
            <div key={cam.cameraId}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">{cam.name}</span>
                <span className="font-mono capitalize text-slate-500">{cam.congestionLevel}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/5">
                <div
                  className={classNames("h-full rounded-full transition-all", BAR_COLOR[cam.congestionLevel])}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
