// Browser-side detection engine (TensorFlow.js COCO-SSD + Tesseract.js). No Python.
//
// For every camera <video> registered by CameraFeedCard it:
//   1. detects vehicles / persons / traffic lights (round-robin across cameras),
//   2. tracks vehicles and applies the rules in rules.js,
//   3. on a violation: zooms the camera view onto that vehicle and follows it,
//      reads its number plate (OCR, a few attempts), saves the evidence frame,
//      and POSTs the violation to /api/violations,
//   4. renders overlays on every animation frame, extrapolating each vehicle's
//      motion between detections so boxes follow the video smoothly.

import { api } from "../api/client";
import { Tracker } from "./tracker.js";
import { evaluateFrame, createRuleState, personsOnBike } from "./rules.js";
import { loadCalib, saveCalib } from "./calibration.js";
import { sampleSignal } from "./signal.js";
import { loadPlateReader, readPlate, plateRegion } from "./plate.js";
import { loadHelmetModel, classifyHead } from "./helmet.js";
import { ClipRecorder, clipsSupported } from "./clips.js";
import { createCollector, cropHead, downloadZip, MAX_CROPS } from "./collector.js";

const VEHICLES = new Set(["car", "motorcycle", "bus", "truck"]);
const COOLDOWN_MS = 10000;
const ZOOM_MS = 7000;
const PLATE_WAIT_MS = 4500;
const OCR_GAP_MS = 1100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function coverTransform(video, cw, ch) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(cw / vw, ch / vh);
  return { scale, offX: (cw - vw * scale) / 2, offY: (ch - vh * scale) / 2, vw, vh };
}

// Where a track probably is *now*, from its recent velocity (video time).
function predictBox(tr, t) {
  const h = tr.history;
  let vx = 0;
  let vy = 0;
  if (h.length >= 2) {
    const a = h[Math.max(0, h.length - 4)];
    const b = h[h.length - 1];
    const dt = b.t - a.t;
    if (dt > 0.05) {
      vx = (b.x - a.x) / dt;
      vy = (b.y - a.y) / dt;
    }
  }
  const dt = clamp(t - tr.lastT, 0, 1.5);
  return { x: tr.box.x + vx * dt, y: tr.box.y + vy * dt, w: tr.box.w, h: tr.box.h };
}

export class DetectionEngine {
  constructor() {
    this.cams = new Map();
    this.model = null;
    this.loading = null;
    this.running = false;
    this.token = 0;
    this.raf = 0;
    this.ocrReady = false;
    this.ocrBusy = false;
    this.backend = null;
    this.maxCameras = Number(localStorage.getItem("trafficAiMaxCameras")) || 2;
    this.light = localStorage.getItem("trafficLightMode") === "true";
    this.lowPower = false; // set automatically when the page itself becomes slow
    this.fps = 60;
    this.lowCount = 0;
    this.listeners = new Set();
    this.helmet = null;
    this.tf = null;
    this.status = { state: "idle", message: "", detections: 0, plates: 0, checksPerSec: 0, helmet: "unknown", light: this.light };
  }

  subscribe(cb) {
    this.listeners.add(cb);
    cb(this.status);
    return () => this.listeners.delete(cb);
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((cb) => cb(this.status));
  }

  async load() {
    if (this.model) return;
    if (!this.loading) {
      this.loading = (async () => {
        const tf = await import("@tensorflow/tfjs");
        await tf.ready();
        this.tf = tf;
        this.backend = tf.getBackend(); // "webgl" (fast) or "cpu" (very slow)
        if (this.backend === "cpu") {
          this.setStatus({ message: "Running on CPU (slow). Turn on hardware acceleration in your browser." });
        }
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        this.model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
      })().finally(() => {
        this.loading = null;
      });
    }
    await this.loading;
  }

  setLightMode(on) {
    this.light = on;
    localStorage.setItem("trafficLightMode", String(on));
    this.setStatus({ light: on });
  }

  setMaxCameras(n) {
    this.maxCameras = n;
    localStorage.setItem("trafficAiMaxCameras", String(n));
  }

  register(id, { video, canvas, zoomEl }) {
    let cam = this.cams.get(id);
    if (!cam) {
      cam = {
        id,
        tracker: new Tracker(),
        rules: createRuleState(),
        calib: loadCalib(id),
        lastT: 0,
        cooldown: {},
        flash: new Map(),
        pending: null,
        calibrating: false,
        zoom: null, // { trackId, until }
        zoomState: { z: 1, tx: 0, ty: 0 },
        signal: "unknown",
        counts: [],
        collect: createCollector(),
        clip: null,
        lastNextId: 1,
        lastTelemetry: Date.now(),
      };
      this.cams.set(id, cam);
    }
    cam.video = video;
    cam.canvas = canvas;
    cam.zoomEl = zoomEl;
  }

  unregister(id) {
    const cam = this.cams.get(id);
    if (cam) {
      if (cam.zoomEl) cam.zoomEl.style.transform = "";
      cam.clip?.dispose();
      cam.clip = null;
      cam.video = null;
      cam.canvas = null;
      cam.zoomEl = null;
      cam.zoomState = { z: 1, tx: 0, ty: 0 };
    }
  }

  getCalibration(id) {
    return this.cams.get(id)?.calib || loadCalib(id);
  }

  setCalibration(id, calib) {
    saveCalib(id, calib);
    const cam = this.cams.get(id);
    if (cam) {
      cam.calib = calib;
      cam.rules = createRuleState();
    }
  }

  setPending(id, point) {
    const cam = this.cams.get(id);
    if (cam) cam.pending = point;
  }

  setCalibrating(id, on) {
    const cam = this.cams.get(id);
    if (cam) {
      cam.calibrating = on;
      if (on) cam.zoom = null;
    }
  }

  // Click position -> normalised video coordinates (accounts for object-cover and zoom).
  toNormalized(id, clientX, clientY) {
    const cam = this.cams.get(id);
    if (!cam?.video || !cam.canvas || !cam.video.videoWidth) return null;
    const rect = cam.canvas.getBoundingClientRect();
    const { z, tx, ty } = cam.zoomState;
    const px = (clientX - rect.left - tx) / z;
    const py = (clientY - rect.top - ty) / z;
    const { scale, offX, offY, vw, vh } = coverTransform(cam.video, rect.width, rect.height);
    return [clamp((px - offX) / (vw * scale), 0, 1), clamp((py - offY) / (vh * scale), 0, 1)];
  }

  /* ---------- training-data collection ---------- */

  setCollecting(id, on) {
    const cam = this.cams.get(id);
    if (cam) cam.collect.on = on;
  }
  collectInfo(id) {
    const c = this.cams.get(id)?.collect;
    return { on: !!c?.on, count: c?.crops.length || 0 };
  }
  clearCollected(id) {
    const cam = this.cams.get(id);
    if (cam) cam.collect.crops = [];
  }
  downloadCollected(id) {
    const cam = this.cams.get(id);
    if (cam?.collect.crops.length) return downloadZip(id, cam.collect.crops);
    return Promise.resolve();
  }

  collectHeads(cam, tracks, persons) {
    const c = cam.collect;
    const now = Date.now();
    if (!c.on || now - c.lastAt < 800 || c.crops.length >= MAX_CROPS) return;
    for (const tr of tracks) {
      if (tr.cls !== "motorcycle") continue;
      for (const p of personsOnBike(tr.box, persons).slice(0, 2)) {
        const crop = cropHead(cam.video, p.box);
        if (crop) c.crops.push(crop);
      }
    }
    c.lastAt = now;
  }

  // Helmet classifier on the riders of the biggest motorcycles (max 3 per check).
  async checkHelmets(cam, tracks, persons) {
    if (!this.helmet || cam.calib.rules?.helmet === false) return [];
    const bikes = tracks
      .filter((tr) => tr.cls === "motorcycle")
      .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)
      .slice(0, 3);
    const vw = cam.video.videoWidth;
    const results = [];
    for (const tr of bikes) {
      let worst = null;
      for (const p of personsOnBike(tr.box, persons).slice(0, 2)) {
        const headPx = p.box.w * 0.9 * vw;
        if (headPx < 16) continue; // too small to judge honestly
        const prob = await classifyHead(this.helmet, cam.video, p.box);
        if (!worst || prob > worst.prob) worst = { trackId: tr.id, prob, headPx };
      }
      if (worst) {
        tr.helmetProb = worst.prob;
        results.push(worst);
      }
    }
    return results;
  }

  async start() {
    if (this.running) return;
    const token = ++this.token;
    this.running = true;
    this.lowPower = false;
    this.lowCount = 0;
    this.setStatus({ state: "loading", message: "Loading detection model…" });
    try {
      await this.load();
    } catch (err) {
      console.error("[detection] model failed to load:", err);
      if (token === this.token) {
        this.running = false;
        this.setStatus({ state: "error", message: "Could not load the model (needs internet on first run)." });
      }
      return;
    }
    if (token !== this.token) return;
    this.setStatus({ state: "running", message: "" });
    this.renderLoop(token);
    this.loop(token);

    // Helmet classifier (optional): present only if you trained and installed one.
    loadHelmetModel(this.tf)
      .then((h) => {
        this.helmet = h;
        this.setStatus({ helmet: h ? "ready" : "missing" });
      })
      .catch((err) => {
        console.warn("[helmet] model failed to load:", err.message);
        this.setStatus({ helmet: "missing" });
      });

    // Plate reader loads in the background; detection works without it.
    loadPlateReader()
      .then(() => {
        this.ocrReady = true;
      })
      .catch((err) => console.warn("[plate] OCR unavailable:", err.message));
  }

  stop() {
    this.token++;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.cams.forEach((cam) => {
      cam.clip?.dispose();
      cam.clip = null;
      cam.zoom = null;
      cam.zoomState = { z: 1, tx: 0, ty: 0 };
      if (cam.zoomEl) cam.zoomEl.style.transform = "";
      cam.canvas?.getContext("2d")?.clearRect(0, 0, cam.canvas.width, cam.canvas.height);
    });
    this.setStatus({ state: "idle", message: "", checksPerSec: 0 });
  }

  /* ---------- detection loop (slow, round-robin) ---------- */

  // Which cameras to analyse this round: on screen, playing, tab visible, and
  // capped at maxCameras (0 = all). Live sources and cameras with an active
  // violation come first so they never starve.
  pickCameras() {
    if (document.hidden) return [];
    const now = Date.now();
    const vh = window.innerHeight;
    const ready = [...this.cams.values()].filter((c) => {
      if (!c.video || !c.canvas || c.video.paused || c.video.readyState < 2 || !c.video.videoWidth) return false;
      const r = c.canvas.getBoundingClientRect();
      return r.bottom > 0 && r.top < vh && r.width > 0;
    });
    const cap = this.backend === "cpu" || this.light || this.lowPower ? 1 : this.maxCameras;
    if (!cap || ready.length <= cap) return ready;
    const priority = (c) => ((c.flash.size && [...c.flash.values()].some((u) => u > now)) ? 2 : 0) + (c.video.srcObject || /^blob:|m3u8/.test(c.video.currentSrc) ? 1 : 0);
    // rotate fairly among equal priorities
    this.rr = (this.rr || 0) + 1;
    return ready
      .map((c, i) => ({ c, p: priority(c), k: (i + this.rr) % ready.length }))
      .sort((a, b) => b.p - a.p || a.k - b.k)
      .slice(0, cap)
      .map((x) => x.c);
  }

  async loop(token) {
    let checks = 0;
    let windowStart = performance.now();
    while (this.running && token === this.token) {
      const cams = this.pickCameras();
      if (cams.length === 0) {
        await sleep(400);
        continue;
      }
      for (const cam of cams) {
        if (!(this.running && token === this.token)) break;
        const started = performance.now();
        try {
          await this.processCamera(cam);
        } catch (err) {
          console.error(`[detection] ${cam.id} failed:`, err);
          await sleep(500);
        }
        checks++;
        // Duty-cycle throttle: rest at least as long as the work took, so the
        // page always has idle time to stay responsive.
        const took = performance.now() - started;
        await sleep(Math.min(1500, Math.max(60, took)));
      }
      const now = performance.now();
      if (now - windowStart >= 3000) {
        this.setStatus({ checksPerSec: Math.round((checks / ((now - windowStart) / 1000)) * 10) / 10 });
        checks = 0;
        windowStart = now;
      }
    }
  }

  async processCamera(cam) {
    const v = cam.video;
    const t = v.currentTime;
    if (t < cam.lastT - 0.5) {
      cam.tracker.reset();
      cam.rules = createRuleState();
      cam.zoom = null;
      cam.lastNextId = 1;
    }
    cam.lastT = t;

    // Analyse a downscaled copy: running the model on a full 1080p frame is several
    // times slower for almost no gain in accuracy.
    const ratio = Math.min(1, (this.light ? 480 : 640) / v.videoWidth);
    const W = Math.round(v.videoWidth * ratio);
    const H = Math.round(v.videoHeight * ratio);
    const dc = (cam.detCanvas ||= document.createElement("canvas"));
    if (dc.width !== W || dc.height !== H) {
      dc.width = W;
      dc.height = H;
    }
    dc.getContext("2d").drawImage(v, 0, 0, W, H);
    const preds = await this.model.detect(dc, 25, 0.45);
    const dets = preds.map((p) => ({
      cls: p.class,
      score: p.score,
      box: { x: p.bbox[0] / W, y: p.bbox[1] / H, w: p.bbox[2] / W, h: p.bbox[3] / H },
    }));

    const tracks = cam.tracker.update(dets.filter((d) => VEHICLES.has(d.cls)), t);
    const persons = dets.filter((d) => d.cls === "person");

    let region = null;
    if (cam.calib.signal) {
      const [sx, sy] = cam.calib.signal;
      region = { x: sx - 0.02, y: sy - 0.03, w: 0.04, h: 0.06 };
    } else {
      const light = dets.filter((d) => d.cls === "traffic light").sort((a, b) => b.score - a.score)[0];
      if (light) region = light.box;
    }
    cam.signal = region ? sampleSignal(v, region) : "unknown";

    this.collectHeads(cam, tracks, persons);
    const helmet = await this.checkHelmets(cam, tracks, persons);
    if (cam.calib.rules?.clips !== false && clipsSupported() && !this.light && !this.lowPower) {
      cam.clip ||= new ClipRecorder();
      cam.clip.touch(cam.video);
    } else if (cam.clip) {
      cam.clip.dispose();
      cam.clip = null;
    }

    const found = evaluateFrame({ state: cam.rules, tracks, persons, signal: cam.signal, t, calib: cam.calib, helmet, videoW: v.videoWidth });
    for (const violation of found) this.report(cam, violation);

    cam.counts.push(tracks.length);
    this.sendTelemetry(cam);
    this.scheduleOcr(cam);
  }

  // Real vehicle counts + congestion for the dashboard (approximate: a vehicle
  // that is lost and re-detected may be counted twice).
  sendTelemetry(cam) {
    if (Date.now() - cam.lastTelemetry < 3000 || cam.counts.length === 0) return;
    const avg = cam.counts.reduce((a, b) => a + b, 0) / cam.counts.length;
    const newVehicles = Math.max(0, cam.tracker.nextId - cam.lastNextId);
    cam.counts = [];
    cam.lastTelemetry = Date.now();
    cam.lastNextId = cam.tracker.nextId;
    api
      .post(`/cameras/telemetry/${cam.id}`, { vehiclesInFrame: Math.round(avg), newVehicles })
      .catch(() => {});
  }

  /* ---------- number plate reading ---------- */

  scheduleOcr(cam) {
    if (!this.ocrReady || this.ocrBusy || !cam.video) return;
    const now = Date.now();
    const t = cam.video.currentTime;
    const vw = cam.video.videoWidth;
    const all = cam.tracker.tracks.filter((tr) => tr.missed === 0 && !tr.plate);
    const flagged = all.filter((tr) => (cam.flash.get(tr.id) || 0) > now);
    // Violators first; otherwise only vehicles big enough to have a readable plate.
    const pool = flagged.length ? flagged : all.filter((tr) => tr.hits >= 3 && tr.box.w * vw >= 70);
    const pick = pool
      .filter((tr) => now - (tr.lastOcrAt || 0) > OCR_GAP_MS)
      .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0];
    if (!pick) return;

    pick.lastOcrAt = now;
    pick.ocrAttempts = (pick.ocrAttempts || 0) + 1;
    this.ocrBusy = true;
    const box = predictBox(pick, t);
    const region = plateRegion(box, pick.cls);
    pick.scan = { region, until: now + 900 };
    readPlate(cam.video, region)
      .then(({ plate, confidence }) => {
        if (!plate) return;
        pick.plateVotes ||= {};
        pick.plateVotes[plate] = (pick.plateVotes[plate] || 0) + 1;
        const [best, votes] = Object.entries(pick.plateVotes).sort((a, b) => b[1] - a[1])[0];
        // Accept after two matching reads, or one confident read of a valid plate.
        if (votes >= 2 || confidence >= 0.7) {
          pick.plate = best;
          this.setStatus({ plates: this.status.plates + 1 });
        }
      })
      .catch((err) => console.warn("[plate] read failed:", err.message))
      .finally(() => {
        this.ocrBusy = false;
      });
  }

  async waitForPlate(track, ms) {
    const end = Date.now() + ms;
    while (!track.plate && Date.now() < end) await sleep(150);
    return track.plate || null;
  }

  /* ---------- smooth rendering (every animation frame) ---------- */

  // Drawing is capped at ~30 fps (15 in light/low-power mode). The loop also measures how
  // fast the page is running: if it stays under 20 fps, low-power mode switches on by itself.
  renderLoop(token) {
    let lastDraw = 0;
    let frames = 0;
    let windowStart = 0;
    const frame = (ts) => {
      if (!(this.running && token === this.token)) return;
      this.raf = requestAnimationFrame(frame);
      if (!windowStart) windowStart = ts;
      frames++;
      if (ts - windowStart >= 3000) {
        this.fps = (frames * 1000) / (ts - windowStart);
        frames = 0;
        windowStart = ts;
        this.lowCount = this.fps < 20 ? this.lowCount + 1 : 0;
        if (this.lowCount >= 2 && !this.lowPower && !this.light) {
          this.lowPower = true;
          this.setStatus({ message: "Page was slow: performance mode switched on (1 camera, no clips)." });
        }
      }
      if (ts - lastDraw < (this.light || this.lowPower ? 66 : 33)) return;
      lastDraw = ts;
      this.cams.forEach((cam) => {
        try {
          this.draw(cam);
        } catch (err) {
          console.error("[render]", err);
        }
      });
    };
    this.raf = requestAnimationFrame(frame);
  }

  updateZoom(cam, geom, t) {
    const { cw, ch, X, Y, vw, vh, scale } = geom;
    const now = Date.now();
    let target = { z: 1, tx: 0, ty: 0 };
    if (cam.zoom && cam.zoom.until > now && !cam.calibrating) {
      const tr = cam.tracker.tracks.find((x) => x.id === cam.zoom.trackId);
      if (tr && t - tr.lastT < 2.5) {
        const b = predictBox(tr, t);
        const bw = b.w * vw * scale;
        const bh = b.h * vh * scale;
        const cx = X(b.x) + bw / 2;
        const cy = Y(b.y) + bh / 2;
        const z = clamp(Math.min((0.4 * cw) / bw, (0.5 * ch) / bh), 1.8, 3.2);
        target = {
          z,
          tx: clamp(cw / 2 - cx * z, cw - cw * z, 0),
          ty: clamp(ch / 2 - cy * z, ch - ch * z, 0),
        };
      }
    }
    const s = cam.zoomState;
    const k = 0.16;
    s.z += (target.z - s.z) * k;
    s.tx += (target.tx - s.tx) * k;
    s.ty += (target.ty - s.ty) * k;
    if (cam.zoomEl) {
      cam.zoomEl.style.transform =
        s.z < 1.01 && target.z === 1 ? "" : `translate(${s.tx}px, ${s.ty}px) scale(${s.z})`;
    }
  }

  draw(cam) {
    const canvas = cam.canvas;
    const v = cam.video;
    if (!canvas || !v || !v.videoWidth) return;
    const tnow = performance.now();
    if (!cam.sizeAt || tnow - cam.sizeAt > 500) {
      cam.cw = canvas.clientWidth;
      cam.ch = canvas.clientHeight;
      cam.sizeAt = tnow;
    }
    const cw = cam.cw;
    const ch = cam.ch;
    if (!cw || !ch) return;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, cw, ch);
    const { scale, offX, offY, vw, vh } = coverTransform(v, cw, ch);
    const baseX = (nx) => offX + nx * vw * scale;
    const baseY = (ny) => offY + ny * vh * scale;
    const t = v.currentTime;
    cam.clip?.tick(v);

    this.updateZoom(cam, { cw, ch, X: baseX, Y: baseY, vw, vh, scale }, t);
    const { z, tx, ty } = cam.zoomState;
    const X = (nx) => baseX(nx) * z + tx;
    const Y = (ny) => baseY(ny) * z + ty;
    const S = vw * scale * z; // normalised width -> px
    const SH = vh * scale * z;

    ctx.lineWidth = 2;
    if (cam.calib.line) {
      const [[x1, y1], [x2, y2]] = cam.calib.line;
      ctx.strokeStyle = "#F2A93B";
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(X(x1), Y(y1));
      ctx.lineTo(X(x2), Y(y2));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#F2A93B";
      ctx.font = "10px monospace";
      ctx.fillText("STOP LINE", X(x1) + 4, Y(y1) - 4);
    }
    for (const k of ["A", "B"]) {
      const ln = cam.calib.speed?.[k];
      if (!ln) continue;
      ctx.strokeStyle = "#8B7FE0";
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(X(ln[0][0]), Y(ln[0][1]));
      ctx.lineTo(X(ln[1][0]), Y(ln[1][1]));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#8B7FE0";
      ctx.font = "10px monospace";
      ctx.fillText(`SPEED ${k}${k === "A" ? ` (${cam.calib.speed.meters} m to B)` : ""}`, X(ln[0][0]) + 4, Y(ln[0][1]) - 4);
    }
    if (cam.calib.signal) {
      const [sx, sy] = cam.calib.signal;
      ctx.strokeStyle = cam.signal === "red" ? "#EF5B5B" : cam.signal === "green" ? "#43C98F" : "#8092AC";
      ctx.beginPath();
      ctx.arc(X(sx), Y(sy), 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "10px monospace";
      ctx.fillText(`SIGNAL ${String(cam.signal || "?").toUpperCase()}`, X(sx) + 12, Y(sy) + 3);
    }
    if (cam.pending) {
      ctx.fillStyle = "#F2A93B";
      ctx.beginPath();
      ctx.arc(X(cam.pending[0]), Y(cam.pending[1]), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const now = Date.now();
    ctx.font = "11px monospace";
    for (const tr of cam.tracker.tracks) {
      if (tr.missed > 0 || t - tr.lastT > 2.0) continue;
      const b = predictBox(tr, t);
      const flagged = (cam.flash.get(tr.id) || 0) > now;
      ctx.lineWidth = flagged ? 3 : 1.5;
      ctx.strokeStyle = flagged ? "#EF5B5B" : "rgba(62,214,208,0.9)";
      ctx.strokeRect(X(b.x), Y(b.y), b.w * S, b.h * SH);
      ctx.fillStyle = flagged ? "#EF5B5B" : "rgba(62,214,208,0.95)";
      const helmetText =
        tr.helmetProb == null ? "" : tr.helmetProb >= 0.75 ? " · NO HELMET" : " · helmet ok";
      ctx.fillText(`${tr.cls} #${tr.id}${helmetText}`, X(b.x) + 2, Math.max(10, Y(b.y) - 4));

      // plate scan area + result
      if (tr.scan && tr.scan.until > now && !tr.plate) {
        const r = plateRegion(b, tr.cls);
        ctx.strokeStyle = "#F2A93B";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(X(r.x), Y(r.y), r.w * S, r.h * SH);
        ctx.setLineDash([]);
        ctx.fillStyle = "#F2A93B";
        ctx.fillText("scanning plate…", X(r.x), Y(r.y + r.h) + 12);
      }
      if (tr.plate) {
        const label = tr.plate;
        const w = ctx.measureText(label).width + 10;
        const px = X(b.x);
        const py = Y(b.y + b.h) + 3;
        ctx.fillStyle = "rgba(11,17,30,0.9)";
        ctx.fillRect(px, py, w, 16);
        ctx.strokeStyle = "#F2A93B";
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, w, 16);
        ctx.fillStyle = "#F2A93B";
        ctx.fillText(label, px + 5, py + 12);
      }
    }

    // HUD while zoomed on a violator
    if (cam.zoom && cam.zoom.until > now && z > 1.15) {
      const tr = cam.tracker.tracks.find((x) => x.id === cam.zoom.trackId);
      const text = `◎ TRACKING #${cam.zoom.trackId} · ${cam.zoom.label}${tr?.plate ? " · " + tr.plate : this.ocrReady ? " · reading plate…" : ""}`;
      ctx.font = "bold 11px monospace";
      const w = ctx.measureText(text).width + 14;
      ctx.fillStyle = "rgba(239,91,91,0.92)";
      ctx.fillRect(8, 8, w, 20);
      ctx.fillStyle = "#fff";
      ctx.fillText(text, 15, 22);
    }
  }

  /* ---------- reporting ---------- */

  captureFrame(cam, track) {
    const v = cam.video;
    const maxW = 800;
    const ratio = Math.min(1, maxW / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * ratio);
    c.height = Math.round(v.videoHeight * ratio);
    const ctx = c.getContext("2d");
    ctx.drawImage(v, 0, 0, c.width, c.height);
    if (track) {
      const b = predictBox(track, v.currentTime);
      ctx.strokeStyle = "#EF5B5B";
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
    }
    return c.toDataURL("image/jpeg", 0.8);
  }

  async report(cam, violation) {
    const last = cam.cooldown[violation.type] || 0;
    if (Date.now() - last < COOLDOWN_MS) return;
    cam.cooldown[violation.type] = Date.now();

    const track = violation.track;
    cam.flash.set(track.id, Date.now() + ZOOM_MS);
    if (!cam.calibrating) {
      cam.zoom = { trackId: track.id, until: Date.now() + ZOOM_MS, label: violation.type.replace(/_/g, " ").toUpperCase() };
    }
    track.lastOcrAt = 0; // read the plate right away
    const clipPromise = cam.clip ? cam.clip.mark() : Promise.resolve(null);

    try {
      // Capture now (the moment of the violation), then give OCR a few seconds.
      const image = this.captureFrame(cam, track);
      const [plate, clipBlob] = await Promise.all([this.waitForPlate(track, PLATE_WAIT_MS), clipPromise]);

      let evidence = {};
      try {
        const { data } = await api.post("/evidence", { cameraId: cam.id, image });
        evidence = { imageUrl: data.imageUrl, imageHash: data.imageHash };
      } catch (err) {
        console.warn("[detection] evidence upload failed, reporting without image:", err.message);
      }

      if (clipBlob) {
        try {
          const { data } = await api.post(`/evidence/clip?cameraId=${encodeURIComponent(cam.id)}`, clipBlob, {
            headers: { "Content-Type": "video/webm" },
            maxBodyLength: Infinity,
          });
          evidence = { ...evidence, clipUrl: data.clipUrl, clipHash: data.clipHash };
        } catch (err) {
          console.warn("[detection] clip upload failed, reporting without clip:", err.message);
        }
      }

      await api.post("/violations", {
        type: violation.type,
        cameraId: cam.id,
        confidence: violation.confidence,
        vehicle: { trackId: track.id, vehicleType: track.cls, plateNumber: plate },
        evidence,
        explanation: {
          summary: violation.summary,
          steps: [
            ...violation.steps,
            plate
              ? { t: violation.steps[violation.steps.length - 1].t + 1, label: "Number plate read", detail: `OCR read ${plate} and it passed state-code and format validation` }
              : { t: violation.steps[violation.steps.length - 1].t + 1, label: "Number plate unreadable", detail: "OCR could not extract a valid plate from the video (too small, blurred or angled)" },
          ],
        },
      });
      this.setStatus({ detections: this.status.detections + 1 });
    } catch (err) {
      console.error("[detection] failed to report violation:", err.response?.data || err.message);
    }
  }
}
