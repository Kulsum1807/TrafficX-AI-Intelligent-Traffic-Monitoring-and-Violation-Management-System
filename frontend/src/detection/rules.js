// Violation rules. Pure functions: no DOM, no network, easy to test.
// All coordinates are normalised (0..1) video coordinates.
//
// Supported with a standard COCO detector:
//   triple_riding : >= 3 persons on one motorcycle for consecutive frames
//   red_light     : vehicle crosses the calibrated stop line while the signal
//                   has been RED for at least MIN_RED_SECONDS
//   wrong_side    : vehicle moves persistently against the configured lane
//                   direction (opt-in; wrong for two-way roads)
// NOT supported without custom-trained models: no_helmet, distracted_driving,
// number-plate reading, calibrated over-speeding.

export const DIRS = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

const MIN_RED_SECONDS = 1.0;
const TRIPLE_STREAK = 2;
const HELMET_THRESHOLD = 0.75; // classifier probability of "no helmet"
const HELMET_STREAK = 2;

export const DEFAULT_RULES = {
  tripleRiding: true,
  redLight: true,
  wrongSide: false,
  helmet: true,
  clips: true,
  overspeed: true, // needs two speed lines + distance
  stopLine: true, // needs stop line + signal
  noPlate: false, // experimental, off by default
};

export const DEFAULT_SPEED = { A: null, B: null, meters: 20, limit: 50 };
const SPEED_TOLERANCE = 0.2; // only flag above limit + 20% (timing at ~2-3 checks/s is approximate)

export function createRuleState() {
  return { redSince: null, tripleStreak: new Map(), helmetStreak: new Map(), fired: new Set(), speed: new Map() };
}

const mean = (arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

function side(a, b, p) {
  return (b[0] - a[0]) * (p.y - a[1]) - (b[1] - a[1]) * (p.x - a[0]);
}

export function personsOnBike(bike, persons) {
  const x0 = bike.x - bike.w * 0.25;
  const x1 = bike.x + bike.w * 1.25;
  const y0 = bike.y - bike.h * 1.0;
  const y1 = bike.y + bike.h * 0.9;
  return persons.filter((p) => {
    const cx = p.box.x + p.box.w / 2;
    const cy = p.box.y + p.box.h / 2;
    return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
  });
}

// Builds steps with times relative to the first step.
function finish(steps) {
  const t0 = Math.min(...steps.map((s) => s.t));
  return steps.map((s) => ({ ...s, t: r1(s.t - t0) })).sort((a, b) => a.t - b.t);
}

export function evaluateFrame({ state, tracks, persons, signal, t, calib, helmet = [], videoW = 1280 }) {
  const rules = { ...DEFAULT_RULES, ...(calib?.rules || {}) };
  const out = [];

  // ---- signal state (used by red-light) ----
  if (signal === "red") {
    if (state.redSince === null) state.redSince = t;
  } else if (signal === "green") {
    state.redSince = null;
  }

  // ---- triple riding ----
  if (rules.tripleRiding) {
    for (const tr of tracks) {
      if (tr.cls !== "motorcycle") continue;
      const riders = personsOnBike(tr.box, persons);
      if (riders.length >= 3) {
        const streak = (state.tripleStreak.get(tr.id) || 0) + 1;
        state.tripleStreak.set(tr.id, streak);
        const key = `triple:${tr.id}`;
        if (streak >= TRIPLE_STREAK && !state.fired.has(key)) {
          state.fired.add(key);
          out.push({
            type: "triple_riding",
            track: tr,
            confidence: r2(mean([tr.score, ...riders.slice(0, 3).map((p) => p.score)])),
            summary: `${riders.length} persons detected on motorcycle #${tr.id}.`,
            steps: finish([
              { t: tr.firstT, label: `Motorcycle #${tr.id} detected`, detail: `Tracked for ${tr.hits} frames` },
              { t, label: `${riders.length} persons associated with the motorcycle`, detail: `Persons overlapped the rider zone in ${streak} consecutive frames (limit: 2)` },
            ]),
          });
        }
      } else {
        state.tripleStreak.set(tr.id, 0);
      }
    }
  }

  // ---- no helmet (needs the trained helmet classifier; `helmet` is empty without it) ----
  if (rules.helmet) {
    for (const h of helmet) {
      const tr = tracks.find((x) => x.id === h.trackId);
      if (!tr) continue;
      if (h.prob >= HELMET_THRESHOLD) {
        const streak = (state.helmetStreak.get(h.trackId) || 0) + 1;
        state.helmetStreak.set(h.trackId, streak);
        const key = `helmet:${h.trackId}`;
        if (streak >= HELMET_STREAK && !state.fired.has(key)) {
          state.fired.add(key);
          out.push({
            type: "no_helmet",
            track: tr,
            confidence: r2(Math.min(0.97, h.prob)),
            summary: `Rider on motorcycle #${tr.id} detected without a helmet.`,
            steps: finish([
              { t: tr.firstT, label: `Motorcycle #${tr.id} detected`, detail: `Tracked for ${tr.hits} frames` },
              { t, label: "Rider head classified: no helmet", detail: `Helmet classifier said no-helmet ${Math.round(h.prob * 100)}% in ${streak} consecutive checks (head ~${Math.round(h.headPx)}px wide)` },
            ]),
          });
        }
      } else {
        state.helmetStreak.set(h.trackId, 0);
      }
    }
  }

  // ---- red light ----
  if (rules.redLight && calib?.line && state.redSince !== null && t - state.redSince >= MIN_RED_SECONDS) {
    const [a, b] = calib.line;
    const dir = DIRS[calib.direction || "down"];
    for (const tr of tracks) {
      const key = `red:${tr.id}`;
      if (state.fired.has(key) || tr.history.length < 3) continue;
      const prev = tr.history[tr.history.length - 2];
      const cur = tr.history[tr.history.length - 1];
      const crossed = side(a, b, prev) * side(a, b, cur) < 0;
      const along = (cur.x - prev.x) * dir[0] + (cur.y - prev.y) * dir[1];
      if (crossed && along > 0) {
        state.fired.add(key);
        out.push({
          type: "red_light",
          track: tr,
          confidence: r2(Math.min(0.97, tr.score)),
          summary: `${tr.cls} #${tr.id} crossed the stop line while the signal was red.`,
          steps: finish([
            { t: state.redSince, label: "Signal state: RED", detail: "Signal colour sampled as red" },
            { t: tr.firstT, label: `Vehicle #${tr.id} tracked`, detail: `Tracked for ${tr.hits} frames before crossing` },
            { t, label: "Stop line crossed", detail: `Crossed the line moving with traffic while RED for ${r1(t - state.redSince)}s` },
          ]),
        });
      }
    }
  }

  // ---- over-speeding: time between two calibrated lines a known distance apart ----
  const sp = calib?.speed;
  if (rules.overspeed && sp?.A && sp?.B && sp.meters > 0) {
    for (const tr of tracks) {
      const key = `speed:${tr.id}`;
      if (state.fired.has(key) || tr.history.length < 2) continue;
      const rec = state.speed.get(tr.id) || {};
      const prev = tr.history[tr.history.length - 2];
      const cur = tr.history[tr.history.length - 1];
      for (const k of ["A", "B"]) {
        if (rec[k] !== undefined) continue;
        const s1 = side(sp[k][0], sp[k][1], prev);
        const s2 = side(sp[k][0], sp[k][1], cur);
        if (s1 * s2 < 0) {
          // interpolate the exact crossing time between the two samples
          rec[k] = prev.t + (cur.t - prev.t) * (Math.abs(s1) / (Math.abs(s1) + Math.abs(s2)));
        }
      }
      state.speed.set(tr.id, rec);
      if (rec.A !== undefined && rec.B !== undefined) {
        state.fired.add(key); // evaluate each vehicle once
        const dt = Math.abs(rec.B - rec.A);
        if (dt >= 0.3 && dt <= 30) {
          const kmh = (sp.meters / dt) * 3.6;
          const limit = sp.limit || 50;
          if (kmh > limit * (1 + SPEED_TOLERANCE)) {
            out.push({
              type: "overspeeding",
              track: tr,
              confidence: r2(Math.min(0.95, 0.6 + (kmh - limit) / limit)),
              summary: `${tr.cls} #${tr.id} measured at about ${Math.round(kmh)} km/h in a ${limit} km/h zone.`,
              steps: finish([
                { t: Math.min(rec.A, rec.B), label: "Entered measurement zone", detail: `Crossed speed line ${rec.A <= rec.B ? "A" : "B"}` },
                { t: Math.max(rec.A, rec.B), label: "Exited measurement zone", detail: `Crossed line ${rec.A <= rec.B ? "B" : "A"} after ${r1(dt)}s` },
                { t: Math.max(rec.A, rec.B), label: "Speed computed", detail: `${sp.meters} m / ${r2(dt)} s = ${Math.round(kmh)} km/h (limit ${limit}, flagged above ${Math.round(limit * (1 + SPEED_TOLERANCE))}). Approximate: depends on the calibrated distance.` },
              ]),
            });
          }
        }
      }
    }
  }

  // ---- stop-line: stationary just past the line while the signal is red ----
  if (rules.stopLine && calib?.line && state.redSince !== null && t - state.redSince >= 2.0) {
    const [a, b] = calib.line;
    const dir = DIRS[calib.direction || "down"];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const sgn = Math.sign(side(a, b, { x: a[0] + dir[0], y: a[1] + dir[1] })) || 1;
    for (const tr of tracks) {
      const key = `stop:${tr.id}`;
      if (state.fired.has(key) || state.fired.has(`red:${tr.id}`) || tr.hits < 5) continue;
      const cur = tr.history[tr.history.length - 1];
      const win = tr.history.filter((p) => cur.t - p.t <= 2.0);
      if (win.length < 3 || cur.t - win[0].t < 1.5) continue;
      const moved = Math.max(...win.map((p) => Math.hypot(p.x - cur.x, p.y - cur.y)));
      const beyond = (side(a, b, cur) * sgn) / len; // perpendicular distance past the line
      if (moved <= 0.012 && beyond > 0 && beyond <= 0.15) {
        state.fired.add(key);
        out.push({
          type: "stop_line",
          track: tr,
          confidence: r2(Math.min(0.9, tr.score * 0.9)),
          summary: `${tr.cls} #${tr.id} stopped past the stop line during a red signal.`,
          steps: finish([
            { t: state.redSince, label: "Signal state: RED", detail: "Signal colour sampled as red" },
            { t: win[0].t, label: `Vehicle #${tr.id} stationary`, detail: `Moved under 1.2% of the frame over ${r1(cur.t - win[0].t)}s` },
            { t, label: "Stopped beyond the stop line", detail: `About ${Math.round(beyond * 100)}% of the frame past the line while RED for ${r1(t - state.redSince)}s` },
          ]),
        });
      }
    }
  }

  // ---- missing plate (experimental): big vehicle, many OCR tries, nothing valid ----
  if (rules.noPlate) {
    for (const tr of tracks) {
      const key = `noplate:${tr.id}`;
      if (state.fired.has(key) || tr.plate) continue;
      if ((tr.ocrAttempts || 0) >= 5 && tr.box.w * videoW >= 160 && t - tr.firstT >= 6) {
        state.fired.add(key);
        out.push({
          type: "no_plate",
          track: tr,
          confidence: 0.5, // deliberately low: OCR failing is not proof there is no plate
          summary: `No valid number plate could be read on ${tr.cls} #${tr.id}.`,
          steps: finish([
            { t: tr.firstT, label: `Vehicle #${tr.id} tracked`, detail: `Visible for ${r1(t - tr.firstT)}s, ~${Math.round(tr.box.w * videoW)}px wide` },
            { t, label: "Plate OCR found nothing valid", detail: `${tr.ocrAttempts} attempts failed. This may be a missing plate OR just poor video quality: officer must check.` },
          ]),
        });
      }
    }
  }

  // ---- wrong side ----
  if (rules.wrongSide) {
    const dir = DIRS[calib?.direction || "down"];
    for (const tr of tracks) {
      const key = `wrong:${tr.id}`;
      if (state.fired.has(key) || tr.history.length < 5) continue;
      const first = tr.history[0];
      const last = tr.history[tr.history.length - 1];
      if (last.t - first.t < 1.0) continue;
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      const along = dx * dir[0] + dy * dir[1];
      const lateral = Math.abs(dx * dir[1] - dy * dir[0]);
      if (along > -0.07 || Math.abs(along) < 1.5 * lateral) continue;
      let against = 0;
      let moving = 0;
      for (let i = 1; i < tr.history.length; i++) {
        const d = (tr.history[i].x - tr.history[i - 1].x) * dir[0] + (tr.history[i].y - tr.history[i - 1].y) * dir[1];
        if (Math.abs(d) > 0.003) {
          moving++;
          if (d < 0) against++;
        }
      }
      if (moving < 3 || against / moving < 0.75) continue;
      state.fired.add(key);
      out.push({
        type: "wrong_side",
        track: tr,
        confidence: r2(Math.min(0.95, tr.score * (against / moving))),
        summary: `${tr.cls} #${tr.id} moved against the lane direction.`,
        steps: finish([
          { t: first.t, label: "Lane direction configured", detail: `Allowed direction: ${calib?.direction || "down"}` },
          { t: last.t, label: `Vehicle #${tr.id} trajectory computed`, detail: `Moved ${Math.round(Math.abs(along) * 100)}% of the frame against traffic over ${r1(last.t - first.t)}s` },
          { t: last.t, label: "Persistent movement", detail: `${against} of ${moving} movement steps opposed the lane direction` },
        ]),
      });
    }
  }

  // Forget old per-track state so memory stays bounded.
  if (state.fired.size > 500) state.fired.clear();
  if (state.tripleStreak.size > 200) state.tripleStreak.clear();
  if (state.helmetStreak.size > 200) state.helmetStreak.clear();

  return out;
}
