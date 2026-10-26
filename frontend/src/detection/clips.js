// Rolling pre/post-event video clips, recorded in the browser (MediaRecorder).
// A downscaled copy of the video is recorded in overlapping 10-second windows
// started every 5 seconds. When a violation happens we keep the window that
// began ~5 s earlier, so the clip holds about 5 s before and 5 s after, as one
// independently playable .webm file. Recording only runs for cameras the
// detector is currently analysing, to keep CPU use low.

const WINDOW_MS = 10000;
const STEP_MS = 5000;

export function clipsSupported() {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && !!HTMLCanvasElement.prototype.captureStream;
}

export class ClipRecorder {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.stream = null;
    this.windows = [];
    this.timer = null;
    this.activeUntil = 0;
    this.lastDraw = 0;
    this.mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm";
  }

  // Called whenever the detector analyses this camera.
  touch(video) {
    this.activeUntil = Date.now() + 12000;
    if (!video.videoWidth) return;
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = 480;
      this.canvas.height = Math.max(2, Math.round((480 * video.videoHeight) / video.videoWidth / 2) * 2);
      this.ctx = this.canvas.getContext("2d");
      this.stream = this.canvas.captureStream(8);
    }
    if (!this.timer) {
      this.spawn();
      this.timer = setInterval(() => {
        if (Date.now() > this.activeUntil) {
          clearInterval(this.timer);
          this.timer = null;
          return;
        }
        this.spawn();
      }, STEP_MS);
    }
  }

  // Called every animation frame; copies the video into the recorded canvas ~10x/second.
  tick(video) {
    if (!this.timer || !this.ctx || !video.videoWidth) return;
    const now = performance.now();
    if (now - this.lastDraw < 125) return;
    this.lastDraw = now;
    this.ctx.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
  }

  spawn() {
    if (!this.stream) return;
    try {
      const rec = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: 350000 });
      const win = { rec, startedAt: Date.now(), chunks: [], keep: false, resolve: null };
      win.promise = new Promise((resolve) => {
        win.resolve = resolve;
      });
      rec.ondataavailable = (e) => e.data.size && win.chunks.push(e.data);
      rec.onstop = () => {
        this.windows = this.windows.filter((w) => w !== win);
        win.resolve(win.keep && win.chunks.length ? new Blob(win.chunks, { type: "video/webm" }) : null);
        win.chunks = win.keep ? win.chunks : [];
      };
      rec.start();
      setTimeout(() => rec.state !== "inactive" && rec.stop(), WINDOW_MS);
      this.windows.push(win);
    } catch (err) {
      console.warn("[clips] recorder failed:", err.message);
    }
  }

  // Keep the window that started about 5 s ago. Resolves with a Blob (or null).
  mark() {
    const now = Date.now();
    const candidates = this.windows
      .filter((w) => w.rec.state === "recording" && now - w.startedAt >= 3000 && now - w.startedAt <= 8000)
      .sort((a, b) => Math.abs(now - a.startedAt - 5000) - Math.abs(now - b.startedAt - 5000));
    const win = candidates[0];
    if (!win) return Promise.resolve(null);
    win.keep = true;
    return Promise.race([win.promise, new Promise((r) => setTimeout(() => r(null), WINDOW_MS + 4000))]);
  }

  dispose() {
    clearInterval(this.timer);
    this.timer = null;
    this.windows.forEach((w) => w.rec.state !== "inactive" && w.rec.stop());
  }
}
