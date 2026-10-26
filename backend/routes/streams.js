// Turns an RTSP / RTMP / HTTP camera feed into HLS so a browser can play it.
// Requires ffmpeg installed on the machine running the backend
// (Windows: `winget install Gyan.FFmpeg`, then reopen the terminal).

import { Router } from "express";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { auth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";

const router = Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const STREAMS_DIR = path.join(__dirname, "..", "streams");
fs.mkdirSync(STREAMS_DIR, { recursive: true });

const bridges = new Map(); // cameraId -> { proc, url, error }

export function stopBridge(cameraId) {
  const b = bridges.get(cameraId);
  if (b) {
    b.proc.kill("SIGKILL");
    bridges.delete(cameraId);
  }
}

export function startBridge(cameraId, url, { realtime = false } = {}) {
  const existing = bridges.get(cameraId);
  if (existing && existing.url === url && !existing.error && existing.proc.exitCode === null) return existing;
  stopBridge(cameraId);

  const dir = path.join(STREAMS_DIR, cameraId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const args = [
    "-hide_banner", "-loglevel", "warning",
    ...(/^rtsp/i.test(url) ? ["-rtsp_transport", "tcp"] : []),
    ...(realtime ? ["-re"] : []),
    "-i", url,
    "-an",
    "-vf", "scale=960:-2",
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-g", "25",
    "-f", "hls", "-hls_time", "1", "-hls_list_size", "6",
    "-hls_flags", "delete_segments+omit_endlist",
    path.join(dir, "index.m3u8"),
  ];

  const bridge = { url, error: null, log: "", proc: null };
  const proc = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
  bridge.proc = proc;
  proc.stderr.on("data", (d) => {
    bridge.log = (bridge.log + d.toString()).slice(-600);
  });
  proc.on("error", (err) => {
    bridge.error = err.code === "ENOENT" ? "ffmpeg is not installed or not on PATH" : err.message;
  });
  proc.on("exit", (code) => {
    if (code !== 0 && code !== null && !bridge.error) bridge.error = bridge.log.trim() || `ffmpeg exited with code ${code}`;
  });
  bridges.set(cameraId, bridge);
  return bridge;
}

async function waitForPlaylist(cameraId, bridge, ms = 15000) {
  const file = path.join(STREAMS_DIR, cameraId, "index.m3u8");
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (bridge.error) return false;
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8").includes(".ts")) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

// POST /api/streams  { cameraId, url }
router.post("/", ...auth("officer", "admin"), async (req, res) => {
  const { cameraId, url } = req.body || {};
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(cameraId || "")) return res.status(400).json({ error: "Invalid cameraId" });
  if (!/^(rtsp|rtmp|https?):\/\//i.test(url || "")) {
    return res.status(400).json({ error: "url must start with rtsp://, rtmp://, http:// or https://" });
  }
  const bridge = startBridge(cameraId, url);
  const ok = await waitForPlaylist(cameraId, bridge);
  if (!ok) {
    const reason = bridge.error || bridge.log.trim() || "No video received from the camera within 15 seconds";
    stopBridge(cameraId);
    return res.status(502).json({ error: reason });
  }
  audit(req, "stream_started", { type: "camera", id: cameraId }, { source: url.replace(/\/\/[^@/]*@/, "//***@") });
  res.json({ hlsUrl: `/streams/${cameraId}/index.m3u8` });
});

// DELETE /api/streams/:cameraId
router.delete("/:cameraId", ...auth("officer", "admin"), (req, res) => {
  stopBridge(req.params.cameraId);
  res.json({ stopped: true });
});

process.on("exit", () => bridges.forEach((b) => b.proc.kill("SIGKILL")));

export default router;
