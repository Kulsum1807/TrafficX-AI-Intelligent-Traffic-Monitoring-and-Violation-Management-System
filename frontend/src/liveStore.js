// Live analytics store: collects real-time events from the socket (camera
// telemetry every ~3 s and new violations) so the charts keep their history
// while you switch between pages.
import { socket } from "./api/socket";

const MAX_POINTS = 100;
const listeners = new Set();
let snapshot = { cameras: {}, events: [], violationTimes: [], version: 0 };

function commit(next) {
  snapshot = { ...next, version: snapshot.version + 1 };
  listeners.forEach((l) => l());
}

socket.on("camera:telemetry", (p) => {
  const cams = { ...snapshot.cameras };
  const prev = cams[p.cameraId] || { points: [] };
  cams[p.cameraId] = {
    name: p.name || p.cameraId,
    congestion: p.congestionLevel,
    last: p.at || Date.now(),
    vehiclesToday: p.vehicleCountToday,
    points: [...prev.points, { t: p.at || Date.now(), v: p.vehiclesInFrame }].slice(-MAX_POINTS),
  };
  commit({ ...snapshot, cameras: cams });
});

socket.on("violation:new", (v) => {
  const now = Date.now();
  commit({
    ...snapshot,
    violationTimes: [...snapshot.violationTimes.filter((t) => now - t < 3600000), now],
    events: [
      { at: now, type: v.type, camera: v.camera?.name || v.cameraLabel, plate: v.vehicle?.plateNumber, severity: v.severity },
      ...snapshot.events,
    ].slice(0, 12),
  });
});

export const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getSnapshot = () => snapshot;
