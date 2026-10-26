import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { loadSource, saveSource } from "../detection/calibration";
import { getToken } from "../auth";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

import {
  Video,
  Power,
  Play,
  SlidersHorizontal,
} from "lucide-react";

import { classNames } from "../utils";

/* =========================================================
   CONGESTION COLORS
========================================================= */

const CONGESTION_DOT = {
  low: "bg-signal-green",
  medium: "bg-signal-cyan",
  high: "bg-signal-amber",
  severe: "bg-signal-red",
};

/* =========================================================
   LIVE CLOCK
========================================================= */

function LiveClock() {
  const [now, setNow] =
    useState(new Date());

  useEffect(() => {
    const timer =
      setInterval(() => {
        setNow(new Date());
      }, 1000);

    return () =>
      clearInterval(timer);
  }, []);

  return (
    <span>
      {now.toLocaleTimeString(
        "en-IN",
        {
          hour12: true,
        }
      )}
    </span>
  );
}

/* =========================================================
   CAMERA FEED CARD
========================================================= */

export default function CameraFeedCard({
  camera,
  latestDetection,
  isEnabled = true,
  onToggle,
  settings,
  engine,
}) {
  /* =======================================================
     VIDEO FILE NAME

     CAM-001 → Cam-001.mp4
     CAM-002 → Cam-002.mp4
     ...
  ======================================================= */

  const videoName =
    camera.cameraId
      ? camera.cameraId.replace(
          /^CAM/i,
          "Cam"
        )
      : "";

  const videoSrc =
    `/videos/${videoName}.mp4`;

  /* =======================================================
     VIDEO SOURCE: recorded clip | webcam | live stream URL
  ======================================================= */

  const [source, setSource] = useState(() => loadSource(camera.cameraId));
  const [sourceDraft, setSourceDraft] = useState(source);
  const [liveError, setLiveError] = useState(null);
  const sourceMode = source.mode;

  function applySource(next) {
    setSource(next);
    setSourceDraft(next);
    saveSource(camera.cameraId, next);
    setVideoError(false);
  }

  /* =======================================================
     SETTINGS
  ======================================================= */

  const cameraMonitoring =
    settings?.cameraMonitoring !==
    false;

  const videoPlayback =
    settings?.videoPlayback !==
    false;

  /* =======================================================
     CAMERA STATUS
  ======================================================= */

  const isOnline =
    cameraMonitoring &&
    isEnabled &&
    camera.status ===
      "online";

  /* =======================================================
     VIDEO ERROR
  ======================================================= */

  const [videoError, setVideoError] =
    useState(false);

  useEffect(() => {
    setVideoError(false);
  }, [videoSrc]);

  /* =======================================================
     VIDEO VISIBILITY

     IMPORTANT:
     We do NOT give the video a changing key.

     This prevents the browser from restarting the video
     whenever Dashboard receives a new violation.
  ======================================================= */

  const shouldShowVideo =
    isOnline &&
    videoPlayback &&
    !videoError;

  const videoRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    setLiveError(null);
    if (!video || !shouldShowVideo || sourceMode === "recording") return undefined;
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      try {
        if (sourceMode === "webcam") {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          video.srcObject = stream;
          await video.play().catch(() => {});
          cleanup = () => {
            stream.getTracks().forEach((t) => t.stop());
            video.srcObject = null;
          };
        } else if (sourceMode === "stream" && source.url) {
          let playUrl = source.url;
          if (/^(rtsp|rtmp):\/\//i.test(playUrl)) {
            const { data } = await api.post("/streams", { cameraId: camera.cameraId, url: playUrl });
            playUrl = API_URL + data.hlsUrl;
          }
          if (cancelled) return;
          if (/\.m3u8/i.test(playUrl)) {
            const Hls = (await import("hls.js")).default;
            if (Hls.isSupported()) {
              const hls = new Hls({
                lowLatencyMode: true,
                xhrSetup: (xhr) => xhr.setRequestHeader("Authorization", `Bearer ${getToken()}`),
              });
              hls.loadSource(playUrl);
              hls.attachMedia(video);
              hls.on(Hls.Events.ERROR, (_e, d) => {
                if (d.fatal) setLiveError(`Stream error: ${d.details}`);
              });
              cleanup = () => hls.destroy();
            } else {
              video.src = `${playUrl}?token=${encodeURIComponent(getToken() || "")}`;
            }
          } else {
            video.src = playUrl;
          }
          await video.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setLiveError(err.response?.data?.error || err.message || "Could not open the video source");
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [sourceMode, source.url, shouldShowVideo, camera.cameraId]);

  // Videos scrolled off-screen are paused: decoding six HD videos at once is the
  // heaviest thing this page does, and nobody is looking at the hidden ones.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !shouldShowVideo || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.05 }
    );
    io.observe(video);
    return () => io.disconnect();
  }, [shouldShowVideo, sourceMode]);

  /* =======================================================
     AI DETECTION (browser-side, see src/detection/)
  ======================================================= */

  const overlayRef = useRef(null);
  const zoomRef = useRef(null);
  const [showSetup, setShowSetup] = useState(false);
  const [calibMode, setCalibMode] = useState(null); // "line" | "signal" | null
  const [pendingPoint, setPendingPoint] = useState(null);
  const [calib, setCalib] = useState(() =>
    engine ? engine.getCalibration(camera.cameraId) : null
  );

  useEffect(() => {
    if (!engine || !shouldShowVideo) return undefined;
    const video = videoRef.current;
    const canvas = overlayRef.current;
    if (!video || !canvas) return undefined;
    engine.register(camera.cameraId, { video, canvas, zoomEl: zoomRef.current });
    setCalib(engine.getCalibration(camera.cameraId));
    return () => engine.unregister(camera.cameraId);
  }, [engine, shouldShowVideo, camera.cameraId]);

  useEffect(() => {
    engine?.setCalibrating(camera.cameraId, !!calibMode);
  }, [engine, calibMode, camera.cameraId]);

  const [collect, setCollect] = useState({ on: false, count: 0 });
  useEffect(() => {
    if (!engine) return undefined;
    const id = setInterval(() => setCollect(engine.collectInfo(camera.cameraId)), 1000);
    return () => clearInterval(id);
  }, [engine, camera.cameraId]);

  function toggleCollect() {
    engine.setCollecting(camera.cameraId, !collect.on);
    setCollect(engine.collectInfo(camera.cameraId));
  }

  function updateCalib(patch) {
    const next = { ...calib, ...patch };
    setCalib(next);
    engine?.setCalibration(camera.cameraId, next);
  }

  // Which calibration mode draws which line.
  const LINE_MODES = {
    line: { label: "stop line", set: (c, pts) => ({ line: pts }) },
    speedA: { label: "speed line A", set: (c, pts) => ({ speed: { ...c.speed, A: pts } }) },
    speedB: { label: "speed line B", set: (c, pts) => ({ speed: { ...c.speed, B: pts } }) },
  };

  function handleOverlayClick(e) {
    if (!calibMode || !engine) return;
    const point = engine.toNormalized(camera.cameraId, e.clientX, e.clientY);
    if (!point) return;
    if (calibMode === "signal") {
      updateCalib({ signal: point });
      setCalibMode(null);
    } else if (LINE_MODES[calibMode]) {
      if (!pendingPoint) {
        setPendingPoint(point);
        engine.setPending(camera.cameraId, point);
      } else {
        updateCalib(LINE_MODES[calibMode].set(calib, [pendingPoint, point]));
        setPendingPoint(null);
        engine.setPending(camera.cameraId, null);
        setCalibMode(null);
      }
    }
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div className="overflow-hidden rounded-xl border border-white/5 bg-ink-850/70 shadow-panel">

      {/* ===================================================
          VIDEO AREA
      =================================================== */}

      <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-ink-900 to-ink-700">

        {/* =================================================
            ACTUAL VIDEO
        ================================================= */}

        {shouldShowVideo ? (
          <div
            ref={zoomRef}
            className="absolute inset-0 origin-top-left will-change-transform"
          >
          <video
            ref={videoRef}
            src={sourceMode === "recording" ? videoSrc : undefined}
            autoPlay
            muted
            loop={sourceMode === "recording"}
            playsInline
            preload="metadata"
            onError={() => {
              if (sourceMode !== "recording") return;
              console.error(
                "Unable to load:",
                videoSrc
              );

              setVideoError(
                true
              );
            }}
            className="absolute inset-0 h-full w-full object-cover"
          />
          </div>
        ) : (
          <div className="absolute inset-0 grid place-items-center">

            <div className="flex flex-col items-center gap-2">

              {!isOnline ? (
                <>
                  <Power
                    size={30}
                    className="text-signal-red/40"
                  />

                  <span className="text-[11px] font-medium tracking-wide text-signal-red/70">
                    CAMERA OFFLINE
                  </span>
                </>
              ) : !videoPlayback ? (
                <>
                  <Video
                    size={30}
                    className="text-signal-amber/40"
                  />

                  <span className="text-[11px] font-medium text-signal-amber/70">
                    VIDEO PLAYBACK DISABLED
                  </span>
                </>
              ) : (
                <>
                  <Video
                    size={30}
                    className="text-signal-red/40"
                  />

                  <span className="text-[11px] font-medium text-signal-red/70">
                    VIDEO UNAVAILABLE
                  </span>

                  <span className="font-mono text-[9px] text-slate-600">
                    {videoSrc}
                  </span>
                </>
              )}

            </div>

          </div>
        )}

        {/* =================================================
            OFFLINE OVERLAY
        ================================================= */}

        {!isOnline && (
          <div className="pointer-events-none absolute inset-0 bg-black/50" />
        )}

        {/* =================================================
            DETECTION BOX
        ================================================= */}

        {/* Live AI overlay: boxes on real vehicles, stop line, signal */}
        {engine && shouldShowVideo && (
          <canvas
            ref={overlayRef}
            onClick={handleOverlayClick}
            className={
              "absolute inset-0 h-full w-full " +
              (calibMode ? "cursor-crosshair" : "pointer-events-none")
            }
          />
        )}

        {calibMode && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 mx-auto w-fit rounded bg-signal-amber/90 px-2 py-1 text-[11px] font-semibold text-ink-950">
            {calibMode === "signal"
              ? "Click on the traffic light"
              : pendingPoint
                ? `Click the second end of the ${LINE_MODES[calibMode]?.label}`
                : `Click the first end of the ${LINE_MODES[calibMode]?.label}`}
          </div>
        )}

        {/* =================================================
            ALERT BANNER
        ================================================= */}

        {latestDetection &&
          isOnline && (
            <div className="pointer-events-none absolute inset-x-0 top-9 z-10 mx-auto w-fit rounded bg-signal-red/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg">
              ⚠ {latestDetection}
            </div>
          )}

        {/* =================================================
            CLOCK
        ================================================= */}

        <div className="absolute left-2 top-2 z-10 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
          <LiveClock />
        </div>

        {/* =================================================
            RECORDING
        ================================================= */}

        {isOnline &&
          videoPlayback && (
            <div className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5">

              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-red" />

              <span className="text-[10px] font-semibold tracking-wide text-slate-200">
                {sourceMode === "recording" ? "RECORDED CLIP" : "LIVE"}
              </span>

            </div>
          )}

        {liveError && (
          <div className="absolute inset-x-2 bottom-12 z-20 rounded bg-black/80 px-2 py-1 text-[11px] text-signal-red">
            {liveError}
          </div>
        )}

        {shouldShowVideo && (
          <button
            type="button"
            onClick={() => setShowSetup((v) => !v)}
            title="AI detection setup"
            className="absolute bottom-2 left-2 z-20 grid h-9 w-9 place-items-center rounded-lg bg-black/50 text-slate-200 ring-1 ring-white/10 backdrop-blur-md hover:bg-black/70"
          >
            <SlidersHorizontal size={15} />
          </button>
        )}

        {/* =================================================
            CAMERA ON/OFF BUTTON
        ================================================= */}

        <button
          type="button"
          onClick={onToggle}
          title={
            isEnabled
              ? "Turn camera off"
              : "Turn camera on"
          }
          className={
            "absolute bottom-2 right-2 z-20 grid h-9 w-9 place-items-center rounded-lg backdrop-blur-md transition-all " +
            (isEnabled
              ? "bg-signal-red/20 text-signal-red ring-1 ring-signal-red/30 hover:bg-signal-red/30"
              : "bg-signal-green/20 text-signal-green ring-1 ring-signal-green/30 hover:bg-signal-green/30")
          }
        >
          {isEnabled ? (
            <Power size={16} />
          ) : (
            <Play
              size={16}
              fill="currentColor"
            />
          )}
        </button>

      </div>

      {showSetup && (
        <div className="space-y-2.5 border-t border-white/5 bg-ink-900/60 px-3 py-3 text-[11px] text-slate-300">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                Video source
                <select
                  value={sourceDraft.mode}
                  onChange={(e) => {
                    const mode = e.target.value;
                    if (mode === "stream") setSourceDraft({ ...sourceDraft, mode });
                    else applySource({ ...sourceDraft, mode });
                  }}
                  className="rounded bg-ink-800 px-1.5 py-1 text-slate-200 ring-1 ring-white/10"
                >
                  <option value="recording">Recorded clip</option>
                  <option value="webcam">Webcam / phone camera (live)</option>
                  <option value="stream">Stream URL (live)</option>
                </select>
              </label>
            </div>
            {sourceDraft.mode === "stream" && (
              <div className="flex gap-2">
                <input
                  value={sourceDraft.url}
                  onChange={(e) => setSourceDraft({ ...sourceDraft, url: e.target.value })}
                  placeholder="rtsp://user:pass@192.168.1.20/stream  or  https://…/index.m3u8"
                  className="min-w-0 flex-1 rounded bg-ink-800 px-2 py-1 text-slate-200 ring-1 ring-white/10 placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => applySource({ ...sourceDraft, mode: "stream" })}
                  className="rounded-md bg-signal-green/10 px-2 py-1 font-medium text-signal-green ring-1 ring-signal-green/25 hover:bg-signal-green/20"
                >
                  Connect
                </button>
              </div>
            )}
            {sourceMode !== "recording" && (
              <p className="text-[10px] text-slate-500">
                RTSP/RTMP cameras are converted to a browser stream by the backend (needs ffmpeg installed).
              </p>
            )}
          </div>
        </div>
      )}

      {engine && showSetup && calib && (
        <div className="space-y-2.5 border-t border-white/5 bg-ink-900/60 px-3 py-3 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCalibMode(calibMode === "line" ? null : "line")}
              className="rounded-md bg-signal-amber/10 px-2 py-1 font-medium text-signal-amber ring-1 ring-signal-amber/25 hover:bg-signal-amber/20"
            >
              {calib.line ? "Redraw stop line" : "Set stop line"}
            </button>
            <button
              type="button"
              onClick={() => setCalibMode(calibMode === "signal" ? null : "signal")}
              className="rounded-md bg-signal-cyan/10 px-2 py-1 font-medium text-signal-cyan ring-1 ring-signal-cyan/25 hover:bg-signal-cyan/20"
            >
              {calib.signal ? "Move signal point" : "Set signal point"}
            </button>
            <label className="flex items-center gap-1">
              Traffic moves
              <select
                value={calib.direction}
                onChange={(e) => updateCalib({ direction: e.target.value })}
                className="rounded bg-ink-800 px-1.5 py-1 text-slate-200 ring-1 ring-white/10"
              >
                <option value="down">down</option>
                <option value="up">up</option>
                <option value="left">left</option>
                <option value="right">right</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => updateCalib({ line: null, signal: null, speed: { ...calib.speed, A: null, B: null } })}
              className="ml-auto text-slate-500 hover:text-slate-300"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {[
              ["tripleRiding", "Triple riding"],
              ["redLight", "Red light (needs line + signal)"],
              ["wrongSide", "Wrong side (one-way roads only)"],
              ["helmet", "No helmet (needs trained model)"],
              ["clips", "Record 10s evidence clip"],
              ["overspeed", "Over-speeding (needs speed lines)"],
              ["stopLine", "Stop-line (needs line + signal)"],
              ["noPlate", "Missing plate (experimental)"],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={!!calib.rules?.[key]}
                  onChange={(e) =>
                    updateCalib({ rules: { ...calib.rules, [key]: e.target.checked } })
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2.5">
            <span className="text-slate-400">Speed</span>
            {["speedA", "speedB"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCalibMode(calibMode === m ? null : m)}
                className="rounded-md bg-signal-cyan/10 px-2 py-1 font-medium text-signal-cyan ring-1 ring-signal-cyan/25 hover:bg-signal-cyan/20"
              >
                {(m === "speedA" ? calib.speed?.A : calib.speed?.B) ? "Redraw" : "Set"} line {m === "speedA" ? "A" : "B"}
              </button>
            ))}
            <label className="flex items-center gap-1">
              distance
              <input
                type="number"
                min="1"
                value={calib.speed?.meters ?? 20}
                onChange={(e) => updateCalib({ speed: { ...calib.speed, meters: Number(e.target.value) || 20 } })}
                className="w-14 rounded bg-ink-800 px-1.5 py-1 text-slate-200 ring-1 ring-white/10"
              />
              m
            </label>
            <label className="flex items-center gap-1">
              limit
              <input
                type="number"
                min="5"
                value={calib.speed?.limit ?? 50}
                onChange={(e) => updateCalib({ speed: { ...calib.speed, limit: Number(e.target.value) || 50 } })}
                className="w-14 rounded bg-ink-800 px-1.5 py-1 text-slate-200 ring-1 ring-white/10"
              />
              km/h
            </label>
            <span className="text-[10px] text-slate-500">Measure the real distance between A and B on the road. Longer is more accurate.</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2.5">
            <span className="text-slate-400">Helmet training data</span>
            <button
              type="button"
              onClick={toggleCollect}
              className={
                "rounded-md px-2 py-1 font-medium ring-1 " +
                (collect.on
                  ? "bg-signal-red/10 text-signal-red ring-signal-red/25"
                  : "bg-white/5 text-slate-200 ring-white/10 hover:bg-white/10")
              }
            >
              {collect.on ? "Stop collecting" : "Collect rider heads"}
            </button>
            <span className="font-mono text-slate-500">{collect.count} saved</span>
            <button
              type="button"
              disabled={!collect.count}
              onClick={() => engine.downloadCollected(camera.cameraId)}
              className="rounded-md bg-signal-green/10 px-2 py-1 font-medium text-signal-green ring-1 ring-signal-green/25 hover:bg-signal-green/20 disabled:opacity-40"
            >
              Download zip
            </button>
            <button
              type="button"
              disabled={!collect.count}
              onClick={() => {
                engine.clearCollected(camera.cameraId);
                setCollect(engine.collectInfo(camera.cameraId));
              }}
              className="text-slate-500 hover:text-slate-300 disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* ===================================================
          CAMERA INFORMATION
      =================================================== */}

      <div className="flex items-center justify-between px-3 py-2.5">

        <div>

          <div className="font-mono text-[13px] font-medium text-slate-100">
            {camera.cameraId}
          </div>

          <div className="text-xs text-slate-400">
            {camera.name}
          </div>

        </div>

        <div className="flex items-center gap-1.5">

          <span
            className={classNames(
              "h-1.5 w-1.5 rounded-full",
              isOnline
                ? CONGESTION_DOT[
                    camera
                      .congestionLevel
                  ] ||
                    "bg-signal-green"
                : "bg-signal-red"
            )}
          />

          <span
            className={classNames(
              "text-[11px] font-medium",
              isOnline
                ? "text-signal-green"
                : "text-signal-red"
            )}
          >
            {isOnline
              ? "Active"
              : "Offline"}
          </span>

        </div>

      </div>

    </div>
  );
}