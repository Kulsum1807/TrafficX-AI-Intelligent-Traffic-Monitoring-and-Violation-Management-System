import { useState } from "react";

import {
  Camera,
  Bell,
  Volume2,
  Target,
  Video,
  ShieldCheck,
  RotateCcw,
  Save,
  Power,
  Play,
} from "lucide-react";

/* =========================================================
   DEFAULT SETTINGS
========================================================= */

const DEFAULT_SETTINGS = {
  cameraMonitoring: true,
  automaticAlerts: true,
  alertSound: true,
  videoPlayback: true,
  confidence: 75,
};

/* =========================================================
   TOGGLE

   OFF:
   [●--------]

   ON:
   [--------●]
========================================================= */

function Toggle({
  enabled,
  onChange,
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() =>
        onChange(!enabled)
      }
      className={
        "relative h-6 w-11 shrink-0 rounded-full transition-all duration-200 " +
        (enabled
          ? "bg-signal-cyan"
          : "bg-slate-700")
      }
    >
      <span
        className={
          "absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow-md transition-transform duration-200 " +
          (enabled
            ? "translate-x-5"
            : "translate-x-0")
        }
      />
    </button>
  );
}

/* =========================================================
   SETTING ROW
========================================================= */

function SettingRow({
  icon: Icon,
  title,
  description,
  children,
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-white/5 px-5 py-5 last:border-b-0">

      <div className="flex items-center gap-4">

        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-signal-cyan/10 ring-1 ring-signal-cyan/20">

          <Icon
            size={18}
            className="text-signal-cyan"
          />

        </div>

        <div>

          <h3 className="text-sm font-medium text-slate-100">
            {title}
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            {description}
          </p>

        </div>

      </div>

      {children}

    </div>
  );
}

/* =========================================================
   SETTINGS PAGE
========================================================= */

export default function Settings({
  cameras = [],
  cameraStates = {},
  onToggleCamera,
}) {

  /* =======================================================
     LOAD SETTINGS
  ======================================================= */

  const [settings, setSettings] =
    useState(() => {
      try {
        const saved =
          localStorage.getItem(
            "trafficSettings"
          );

        return saved
          ? {
              ...DEFAULT_SETTINGS,
              ...JSON.parse(
                saved
              ),
            }
          : DEFAULT_SETTINGS;
      } catch {
        return DEFAULT_SETTINGS;
      }
    });

  const [saved, setSaved] =
    useState(false);

  /* =======================================================
     UPDATE SETTING
  ======================================================= */

  function updateSetting(
    key,
    value
  ) {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));

    setSaved(false);
  }

  /* =======================================================
     SAVE
  ======================================================= */

  function saveSettings() {
    localStorage.setItem(
      "trafficSettings",
      JSON.stringify(settings)
    );

    window.dispatchEvent(
      new CustomEvent(
        "trafficSettingsChanged",
        {
          detail: settings,
        }
      )
    );

    setSaved(true);

    setTimeout(() => {
      setSaved(false);
    }, 2000);
  }

  /* =======================================================
     RESET
  ======================================================= */

  function resetSettings() {
    setSettings(
      DEFAULT_SETTINGS
    );

    localStorage.setItem(
      "trafficSettings",
      JSON.stringify(
        DEFAULT_SETTINGS
      )
    );

    window.dispatchEvent(
      new CustomEvent(
        "trafficSettingsChanged",
        {
          detail:
            DEFAULT_SETTINGS,
        }
      )
    );

    setSaved(false);
  }

  /* =======================================================
     CAMERA COUNTS
  ======================================================= */

  const onlineCount =
    cameras.filter(
      (camera) =>
        cameraStates[
          camera.cameraId
        ] !== false
    ).length;

  const offlineCount =
    cameras.length -
    onlineCount;

  /* =======================================================
     USER
  ======================================================= */

  let trafficUser = null;

  try {
    trafficUser = JSON.parse(
      localStorage.getItem(
        "trafficUser"
      ) || "null"
    );
  } catch {
    trafficUser = null;
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <section>

      {/* =================================================
          HEADER
      ================================================= */}

      <div className="mb-6 flex items-end justify-between">

        <div>

          <h1 className="text-xl font-semibold text-slate-100">
            Settings
          </h1>

          <p className="mt-1 text-sm text-slate-400">
            Manage your smart traffic monitoring system.
          </p>

        </div>

        <div className="flex items-center gap-2">

          <button
            type="button"
            onClick={
              resetSettings
            }
            className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
          >

            <RotateCcw
              size={14}
            />

            Reset

          </button>

          <button
            type="button"
            onClick={
              saveSettings
            }
            className="flex items-center gap-2 rounded-lg bg-signal-cyan/10 px-3 py-2 text-xs font-semibold text-signal-cyan ring-1 ring-signal-cyan/25 transition hover:bg-signal-cyan/20"
          >

            <Save
              size={14}
            />

            {saved
              ? "Saved ✓"
              : "Save Changes"}

          </button>

        </div>

      </div>

      {/* =================================================
          SYSTEM STATUS
      ================================================= */}

      <div className="mb-5 rounded-xl border border-white/5 bg-ink-850/70 p-5">

        <div className="flex items-center justify-between">

          <div className="flex items-center gap-4">

            <div className="grid h-11 w-11 place-items-center rounded-lg bg-signal-green/10 ring-1 ring-signal-green/20">

              <ShieldCheck
                size={20}
                className="text-signal-green"
              />

            </div>

            <div>

              <h2 className="text-sm font-semibold text-slate-100">
                Traffic Monitoring System
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Monitoring configuration is active.
              </p>

            </div>

          </div>

          <span className="flex items-center gap-2 rounded-full bg-signal-green/10 px-3 py-1.5 text-xs font-medium text-signal-green ring-1 ring-signal-green/25">

            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-green" />

            Operational

          </span>

        </div>

      </div>

      {/* =================================================
          MONITORING
      ================================================= */}

      <div className="mb-5 overflow-hidden rounded-xl border border-white/5 bg-ink-850/70">

        <div className="border-b border-white/5 px-5 py-4">

          <h2 className="text-sm font-semibold text-slate-100">
            Monitoring
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Configure camera and violation monitoring.
          </p>

        </div>

        <SettingRow
          icon={Camera}
          title="Camera Monitoring"
          description="Enable monitoring of connected traffic cameras."
        >
          <Toggle
            enabled={
              settings.cameraMonitoring
            }
            onChange={(value) =>
              updateSetting(
                "cameraMonitoring",
                value
              )
            }
          />
        </SettingRow>

        <SettingRow
          icon={Bell}
          title="Automatic Alerts"
          description="Generate notifications when violations are detected."
        >
          <Toggle
            enabled={
              settings.automaticAlerts
            }
            onChange={(value) =>
              updateSetting(
                "automaticAlerts",
                value
              )
            }
          />
        </SettingRow>

        <SettingRow
          icon={Volume2}
          title="Alert Sound"
          description="Play an alert sound when a new violation arrives."
        >
          <Toggle
            enabled={
              settings.alertSound
            }
            onChange={(value) =>
              updateSetting(
                "alertSound",
                value
              )
            }
          />
        </SettingRow>

        <SettingRow
          icon={Video}
          title="Video Playback"
          description="Enable playback of configured camera video feeds."
        >
          <Toggle
            enabled={
              settings.videoPlayback
            }
            onChange={(value) =>
              updateSetting(
                "videoPlayback",
                value
              )
            }
          />
        </SettingRow>

      </div>

      {/* =================================================
          CAMERA CONTROL
      ================================================= */}

      <div className="mb-5 overflow-hidden rounded-xl border border-white/5 bg-ink-850/70">

        <div className="border-b border-white/5 px-5 py-4">

          <div className="flex items-center justify-between">

            <div>

              <h2 className="text-sm font-semibold text-slate-100">
                Camera Control
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Start or stop individual traffic cameras.
              </p>

            </div>

            <div className="flex items-center gap-4 text-[11px]">

              <span className="flex items-center gap-1.5 text-signal-green">

                <span className="h-1.5 w-1.5 rounded-full bg-signal-green" />

                {onlineCount} Online

              </span>

              <span className="flex items-center gap-1.5 text-signal-red">

                <span className="h-1.5 w-1.5 rounded-full bg-signal-red" />

                {offlineCount} Offline

              </span>

            </div>

          </div>

        </div>

        {/* =================================================
            CAMERA LIST
        ================================================= */}

        {cameras.map(
          (camera) => {

            const enabled =
              cameraStates[
                camera.cameraId
              ] !== false;

            return (
              <div
                key={
                  camera._id ||
                  camera.cameraId
                }
                className="flex items-center justify-between border-b border-white/5 px-5 py-4 last:border-b-0"
              >

                {/* CAMERA */}

                <div className="flex min-w-0 items-center gap-4">

                  <div
                    className={
                      "grid h-10 w-10 shrink-0 place-items-center rounded-lg " +
                      (enabled
                        ? "bg-signal-green/10 ring-1 ring-signal-green/20"
                        : "bg-signal-red/10 ring-1 ring-signal-red/20")
                    }
                  >

                    <Camera
                      size={18}
                      className={
                        enabled
                          ? "text-signal-green"
                          : "text-signal-red"
                      }
                    />

                  </div>

                  <div className="min-w-0">

                    <p className="font-mono text-sm font-semibold text-slate-100">
                      {
                        camera.cameraId
                      }
                    </p>

                    <p className="mt-1 truncate text-xs text-slate-500">
                      {camera.name}
                    </p>

                  </div>

                </div>

                {/* STATUS + BUTTON */}

                <div className="ml-4 flex shrink-0 items-center gap-4">

                  <span
                    className={
                      "text-[11px] font-semibold tracking-wide " +
                      (enabled
                        ? "text-signal-green"
                        : "text-signal-red")
                    }
                  >
                    {enabled
                      ? "ONLINE"
                      : "OFFLINE"}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      onToggleCamera(
                        camera.cameraId
                      )
                    }
                    title={
                      enabled
                        ? `Turn ${camera.cameraId} off`
                        : `Turn ${camera.cameraId} on`
                    }
                    aria-label={
                      enabled
                        ? `Turn ${camera.cameraId} off`
                        : `Turn ${camera.cameraId} on`
                    }
                    className={
                      "grid h-9 w-9 place-items-center rounded-lg transition-all duration-200 " +
                      (enabled
                        ? "bg-signal-red/10 text-signal-red ring-1 ring-signal-red/20 hover:bg-signal-red/20"
                        : "bg-signal-green/10 text-signal-green ring-1 ring-signal-green/20 hover:bg-signal-green/20")
                    }
                  >

                    {enabled ? (
                      <Power
                        size={16}
                      />
                    ) : (
                      <Play
                        size={16}
                        fill="currentColor"
                      />
                    )}

                  </button>

                </div>

              </div>
            );
          }
        )}

        {cameras.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500">
            No cameras available.
          </div>
        )}

      </div>

      {/* =================================================
          DETECTION
      ================================================= */}

      <div className="mb-5 overflow-hidden rounded-xl border border-white/5 bg-ink-850/70">

        <div className="border-b border-white/5 px-5 py-4">

          <h2 className="text-sm font-semibold text-slate-100">
            Detection
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Configure the minimum confidence used for detections.
          </p>

        </div>

        <div className="px-5 py-5">

          <div className="mb-4 flex items-center justify-between">

            <div className="flex items-center gap-4">

              <div className="grid h-10 w-10 place-items-center rounded-lg bg-signal-amber/10 ring-1 ring-signal-amber/20">

                <Target
                  size={18}
                  className="text-signal-amber"
                />

              </div>

              <div>

                <h3 className="text-sm font-medium text-slate-100">
                  Detection Confidence
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Minimum confidence threshold
                </p>

              </div>

            </div>

            <span className="font-mono text-sm font-semibold text-signal-cyan">
              {
                settings.confidence
              }
              %
            </span>

          </div>

          <input
            type="range"
            min="50"
            max="100"
            step="5"
            value={
              settings.confidence
            }
            onChange={(e) =>
              updateSetting(
                "confidence",
                Number(
                  e.target.value
                )
              )
            }
            className="w-full cursor-pointer accent-cyan-400"
          />

          <div className="mt-2 flex justify-between text-[10px] text-slate-600">

            <span>50%</span>
            <span>75%</span>
            <span>100%</span>

          </div>

        </div>

      </div>

      {/* =================================================
          CAMERA NETWORK
      ================================================= */}

      <div className="mb-5 overflow-hidden rounded-xl border border-white/5 bg-ink-850/70">

        <div className="border-b border-white/5 px-5 py-4">

          <h2 className="text-sm font-semibold text-slate-100">
            Camera Network
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Current camera network status.
          </p>

        </div>

        <div className="grid grid-cols-3 gap-px bg-white/5">

          <div className="bg-ink-850/70 p-5">

            <p className="text-[11px] text-slate-500">
              Total Cameras
            </p>

            <p className="mt-2 font-mono text-xl font-semibold text-slate-100">
              {
                String(
                  cameras.length
                ).padStart(2, "0")
              }
            </p>

          </div>

          <div className="bg-ink-850/70 p-5">

            <p className="text-[11px] text-slate-500">
              Online
            </p>

            <p className="mt-2 font-mono text-xl font-semibold text-signal-green">
              {
                String(
                  onlineCount
                ).padStart(2, "0")
              }
            </p>

          </div>

          <div className="bg-ink-850/70 p-5">

            <p className="text-[11px] text-slate-500">
              Offline
            </p>

            <p className="mt-2 font-mono text-xl font-semibold text-signal-red">
              {
                String(
                  offlineCount
                ).padStart(2, "0")
              }
            </p>

          </div>

        </div>

      </div>

      {/* =================================================
          ADMINISTRATOR
      ================================================= */}

      <div className="overflow-hidden rounded-xl border border-white/5 bg-ink-850/70">

        <div className="border-b border-white/5 px-5 py-4">

          <h2 className="text-sm font-semibold text-slate-100">
            Administrator Access
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Current authenticated administrator.
          </p>

        </div>

        <div className="flex items-center justify-between px-5 py-5">

          <div className="flex items-center gap-4">

            <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-signal-cyan to-signal-amber text-xs font-bold text-ink-950">
              AC
            </div>

            <div>

              <p className="text-sm font-medium text-slate-100">
                {
                  trafficUser?.username ||
                  "admin"
                }
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {
                  trafficUser?.role ||
                  "Administrator"
                }
              </p>

            </div>

          </div>

          <span className="flex items-center gap-2 rounded-full bg-signal-green/10 px-3 py-1.5 text-[11px] font-medium text-signal-green ring-1 ring-signal-green/20">

            <span className="h-1.5 w-1.5 rounded-full bg-signal-green" />

            Authorized

          </span>

        </div>

      </div>

    </section>
  );
}