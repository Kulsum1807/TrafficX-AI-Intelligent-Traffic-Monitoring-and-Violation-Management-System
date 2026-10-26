export const SEVERITY_STYLES = {
  critical: { text: "text-signal-red", bg: "bg-signal-red/15", ring: "ring-signal-red/30", label: "Critical" },
  high: { text: "text-signal-amber", bg: "bg-signal-amber/15", ring: "ring-signal-amber/30", label: "High" },
  medium: { text: "text-signal-cyan", bg: "bg-signal-cyan/15", ring: "ring-signal-cyan/30", label: "Medium" },
  low: { text: "text-slate-300", bg: "bg-slate-500/15", ring: "ring-slate-400/30", label: "Low" },
};

export const TYPE_LABELS = {
  red_light: "Red Light Violation",
  no_helmet: "No Helmet",
  triple_riding: "Triple Riding",
  wrong_side: "Wrong Side Driving",
  stop_line: "Stop-Line Violation",
  distracted_driving: "Distracted Driving",
  no_plate: "Missing Number Plate",
  overspeeding: "Overspeeding",
};

export function timeAgo(dateString) {
  const diffMs = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function classNames(...vals) {
  return vals.filter(Boolean).join(" ");
}
