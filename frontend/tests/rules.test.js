import test from "node:test";
import assert from "node:assert/strict";
import { Tracker } from "../src/detection/tracker.js";
import { evaluateFrame, createRuleState } from "../src/detection/rules.js";
import { parsePlate } from "../src/detection/plateParse.js";
import { findNoHelmetIndex } from "../src/detection/helmet.js";

const box = (cx, by, w = 0.06, h = 0.1) => ({ x: cx - w / 2, y: by - h, w, h });

// Runs a path of positions through tracker + rules and returns everything that fired.
function run({ path, calib, signal = "unknown", persons = [], cls = "car", dt = 0.4, w = 0.06, extra = () => ({}), videoW = 1280 }) {
  const tr = new Tracker();
  const st = createRuleState();
  const hits = [];
  path.forEach(([x, y], i) => {
    const t = i * dt;
    const tracks = tr.update([{ cls, score: 0.9, box: box(x, y, w) }], t);
    tracks.forEach((k) => Object.assign(k, extra(k, i)));
    hits.push(...evaluateFrame({ state: st, tracks, persons, signal: typeof signal === "function" ? signal(t) : signal, t, calib, videoW }));
  });
  return hits;
}
const down = (x, y0, y1, n) => Array.from({ length: n }, (_, i) => [x, y0 + ((y1 - y0) * i) / (n - 1)]);
const only = (rules) => ({ rules: { tripleRiding: false, redLight: false, wrongSide: false, helmet: false, overspeed: false, stopLine: false, noPlate: false, ...rules } });

test("red light: fires on red, not on green, not against traffic", () => {
  const calib = { ...only({ redLight: true }), line: [[0, 0.6], [1, 0.6]], direction: "down" };
  const r = run({ path: down(0.5, 0.35, 0.9, 14), calib, signal: "red" });
  assert.equal(r.length, 1);
  assert.equal(r[0].type, "red_light");
  assert.equal(run({ path: down(0.5, 0.35, 0.9, 14), calib, signal: "green" }).length, 0);
  assert.equal(run({ path: down(0.5, 0.9, 0.35, 14), calib, signal: "red" }).length, 0);
});

test("over-speeding: time between two lines gives the speed", () => {
  const calib = { ...only({ overspeed: true }), speed: { A: [[0, 0.4], [1, 0.4]], B: [[0, 0.7], [1, 0.7]], meters: 20, limit: 50 } };
  // fast: crosses 0.3 of the frame in ~1.0 s => 20 m / 1.0 s = 72 km/h
  const fast = run({ path: down(0.5, 0.3, 0.8, 14), calib, dt: 0.15 });
  assert.equal(fast.length, 1);
  assert.equal(fast[0].type, "overspeeding");
  const kmh = Number(/(\d+) km\/h \(limit/.exec(fast[0].steps.at(-1).detail)[1]);
  assert.ok(kmh >= 60 && kmh <= 90, `computed ${kmh} km/h`);
  // slow: same distance in ~3 s => 24 km/h, no violation
  assert.equal(run({ path: down(0.5, 0.3, 0.8, 14), calib, dt: 0.45 }).length, 0);
  // not calibrated => never fires
  assert.equal(run({ path: down(0.5, 0.3, 0.8, 14), calib: only({ overspeed: true }), dt: 0.15 }).length, 0);
});

test("over-speeding works in either direction through the lines", () => {
  const calib = { ...only({ overspeed: true }), speed: { A: [[0, 0.4], [1, 0.4]], B: [[0, 0.7], [1, 0.7]], meters: 20, limit: 50 } };
  assert.equal(run({ path: down(0.5, 0.8, 0.3, 14), calib, dt: 0.15 }).length, 1);
});

test("stop-line: stationary just past the line during red", () => {
  const calib = { ...only({ stopLine: true }), line: [[0, 0.6], [1, 0.6]], direction: "down" };
  const path = [...down(0.5, 0.4, 0.66, 4), ...Array(12).fill([0.5, 0.66])]; // arrives, then waits 0.06 past the line
  const r = run({ path, calib, signal: "red", dt: 0.5 });
  assert.equal(r.length, 1);
  assert.equal(r[0].type, "stop_line");
  assert.equal(run({ path, calib, signal: "green", dt: 0.5 }).length, 0, "no violation on green");
  const behind = [...down(0.5, 0.3, 0.55, 4), ...Array(12).fill([0.5, 0.55])]; // waiting correctly behind the line
  assert.equal(run({ path: behind, calib, signal: "red", dt: 0.5 }).length, 0);
});

test("missing plate (experimental): only after many failed reads on a big vehicle", () => {
  const calib = only({ noPlate: true });
  const path = down(0.5, 0.4, 0.9, 20);
  const big = run({ path, calib, w: 0.2, dt: 0.5, extra: () => ({ ocrAttempts: 6 }) });
  assert.equal(big.length, 1);
  assert.equal(big[0].confidence, 0.5);
  assert.equal(run({ path, calib, w: 0.2, dt: 0.5, extra: () => ({ ocrAttempts: 2 }) }).length, 0, "too few attempts");
  assert.equal(run({ path, calib, w: 0.05, dt: 0.5, extra: () => ({ ocrAttempts: 6 }) }).length, 0, "vehicle too small");
  assert.equal(run({ path, calib, w: 0.2, dt: 0.5, extra: () => ({ ocrAttempts: 6, plate: "GJ01AB1234" }) }).length, 0, "plate was read");
});

test("triple riding and wrong side", () => {
  const moto = box(0.5, 0.6, 0.05, 0.07);
  const persons = [0.48, 0.5, 0.52].map((x) => ({ cls: "person", score: 0.8, box: { x: x - 0.015, y: 0.45, w: 0.03, h: 0.1 } }));
  const triple = run({ path: [[0.5, 0.6], [0.5, 0.6], [0.5, 0.6]], calib: only({ tripleRiding: true }), cls: "motorcycle", w: 0.05, persons });
  assert.equal(triple.length, 1);
  assert.equal(triple[0].type, "triple_riding");
  const wrong = run({ path: down(0.5, 0.9, 0.55, 10), calib: { ...only({ wrongSide: true }), direction: "down" } });
  assert.equal(wrong.length, 1);
  assert.equal(wrong[0].type, "wrong_side");
  assert.equal(run({ path: down(0.5, 0.3, 0.65, 10), calib: { ...only({ wrongSide: true }), direction: "down" } }).length, 0);
  void moto;
});

test("plate parsing and helmet label mapping", () => {
  assert.equal(parsePlate("gj 01 ab 1234"), "GJ01AB1234");
  assert.equal(parsePlate("GJO1AB1234"), "GJ01AB1234");
  assert.equal(parsePlate("ZZ99ZZ9999"), null);
  assert.equal(findNoHelmetIndex(["helmet", "no_helmet"]), 1);
  assert.equal(findNoHelmetIndex(["No Helmet", "Helmet"]), 0);
  assert.equal(findNoHelmetIndex(["Class 1", "Class 2"]), -1);
});

test("tracker keeps stable IDs", () => {
  const tr = new Tracker();
  const ids = new Set();
  for (let i = 0; i < 10; i++) tr.update([{ cls: "car", score: 0.9, box: box(0.3, 0.4 + i * 0.03) }, { cls: "truck", score: 0.9, box: box(0.7, 0.4 + i * 0.03) }], i * 0.4).forEach((o) => ids.add(o.id));
  assert.equal(ids.size, 2);
});
