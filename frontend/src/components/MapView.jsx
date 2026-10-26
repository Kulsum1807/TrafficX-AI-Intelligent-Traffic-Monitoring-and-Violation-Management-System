import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getHeatmap } from "../api/client";

const COLORS = { low: "#43C98F", medium: "#3ED6D0", high: "#F2A93B", severe: "#EF5B5B" };

export default function MapView({ cameras }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [counts, setCounts] = useState({});
  const [error, setError] = useState(false);

  // init map once
  useEffect(() => {
    const map = L.map(elRef.current, { zoomControl: true }).setView([23.03, 72.55], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
      className: "map-tiles",
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => map.remove();
  }, []);

  // violations per camera
  useEffect(() => {
    let alive = true;
    const load = () =>
      getHeatmap()
        .then((rows) => alive && setCounts(Object.fromEntries(rows.map((r) => [r.cameraId, r.count]))))
        .catch(() => alive && setError(true));
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // draw markers
  useEffect(() => {
    const layer = layerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    const pts = [];
    cameras.forEach((c) => {
      const { lat, lng } = c.location || {};
      if (typeof lat !== "number" || typeof lng !== "number") return;
      const n = counts[c.cameraId] || 0;
      const color = COLORS[c.congestionLevel] || COLORS.low;
      const marker = L.circleMarker([lat, lng], {
        radius: 9 + Math.min(18, Math.sqrt(n) * 1.6),
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.35,
      }).bindPopup(
        `<strong>${c.name}</strong><br/><span style="font-family:monospace">${c.cameraId}</span><br/>` +
          `Status: ${c.status}<br/>Congestion: ${c.congestionLevel}<br/>` +
          `Vehicles today: ${c.vehicleCountToday ?? 0}<br/>Violations: ${n}`
      );
      marker.addTo(layer);
      pts.push([lat, lng]);
    });
    if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 15 });
  }, [cameras, counts]);

  const missing = cameras.filter((c) => typeof c.location?.lat !== "number").length;

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-slate-100">Map</h1>
        <p className="mt-1 text-sm text-slate-400">
          Camera locations. Circle colour is the live congestion level; size grows with violations recorded there.
        </p>
      </div>

      <div className="relative z-0 overflow-hidden rounded-2xl border border-white/5 shadow-panel">
        <div ref={elRef} style={{ height: "62vh", background: "#0b111e" }} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        {Object.entries(COLORS).map(([k, c]) => (
          <span key={k} className="flex items-center gap-1.5 capitalize">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} /> {k}
          </span>
        ))}
        {missing > 0 && <span className="text-signal-amber">{missing} camera(s) have no coordinates</span>}
        {error && <span className="text-signal-red">Could not load violation counts</span>}
        <span className="ml-auto text-slate-600">Map tiles need internet</span>
      </div>
    </div>
  );
}
