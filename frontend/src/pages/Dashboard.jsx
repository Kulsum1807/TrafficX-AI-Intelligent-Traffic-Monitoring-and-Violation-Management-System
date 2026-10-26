import { useEffect, useState, useCallback, useMemo } from "react";

import {
  AlertTriangle,
  Camera as CameraIcon,
  Activity,
  Gauge,
} from "lucide-react";

import Sidebar from "../components/Sidebar";
import TopBar from "../components/TopBar";
import StatCard from "../components/StatCard";
import CameraFeedCard from "../components/CameraFeedCard";
import ViolationCard from "../components/ViolationCard";
import CongestionHeatmap from "../components/CongestionHeatmap";
import ViolationTrendChart from "../components/ViolationTrendChart";
import ViolationsByTypeChart from "../components/ViolationsByTypeChart";
import SettingsPage from "./Settings";
import PatrolForecast from "../components/PatrolForecast";
import OffenderTable from "../components/OffenderTable";
import IntegrityPanel from "../components/IntegrityPanel";
import AiDetectionToggle from "../components/AiDetectionToggle";
import MapView from "../components/MapView";
import AdminPanel from "../components/AdminPanel";
import ChallanPanel from "../components/ChallanPanel";
import ReportsPanel from "../components/ReportsPanel";
import LiveAnalytics from "../components/LiveAnalytics";
import { hasRole } from "../auth";
import { DetectionEngine } from "../detection/engine";

import {
  getCameras,
  getViolations,
  getSummary,
  getViolationTrends,
  getViolationsByType,
  reviewViolation,
} from "../api/client";

import { socket } from "../api/socket";
import { TYPE_LABELS } from "../utils";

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
   CAMERA GRID
========================================================= */

function CameraGrid({
  cameras,
  latestByCamera,
  cameraStates,
  settings,
  onToggleCamera,
  engine,
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

      {cameras.map(
        (camera) => (
          <CameraFeedCard
            key={
              camera._id ||
              camera.cameraId
            }
            camera={camera}
            latestDetection={
              latestByCamera[
                camera.cameraId
              ]
            }
            isEnabled={
              cameraStates[
                camera.cameraId
              ] !== false
            }
            settings={
              settings
            }
            engine={engine}
            onToggle={() =>
              onToggleCamera(
                camera.cameraId
              )
            }
          />
        )
      )}

      {cameras.length === 0 && (
        <div className="col-span-full rounded-xl border border-white/5 bg-ink-800/40 p-10 text-center text-sm text-slate-500">
          No cameras found.
        </div>
      )}

    </div>
  );
}

/* =========================================================
   VIOLATION LIST
========================================================= */

function ViolationList({
  violations,
  onReview,
}) {
  return (
    <div className="space-y-2.5">

      {violations.map(
        (violation) => (
          <ViolationCard
            key={
              violation._id
            }
            violation={
              violation
            }
            onReview={
              onReview
            }
          />
        )
      )}

      {violations.length === 0 && (
        <div className="rounded-lg border border-white/5 bg-ink-800/40 p-6 text-center text-sm text-slate-500">
          No violations found.
        </div>
      )}

    </div>
  );
}

/* =========================================================
   DASHBOARD
========================================================= */

export default function Dashboard({
  onLogout,
}) {
  /* =======================================================
     ACTIVE SECTION
  ======================================================= */

  const [
    activeSection,
    setActiveSection,
  ] = useState("overview");

  /* =======================================================
     SEARCH
  ======================================================= */

  const [
    searchQuery,
    setSearchQuery,
  ] = useState("");

  /* Violations page: newest first, or priority (risk + severity) */
  const [sortMode, setSortMode] = useState("newest");

  /* Real-time: keep congestion, counts and charts live without waiting for the 30s refresh */
  useEffect(() => {
    // At most one refresh every 15 s, and the page only re-renders when something
    // visible changed (the Live analytics panel has its own fast channel).
    let lastRefresh = 0;
    const refresh = () => {
      if (Date.now() - lastRefresh < 15000) return;
      lastRefresh = Date.now();
      getSummary().then(setSummary).catch(() => {});
      getViolationTrends(24).then(setTrends).catch(() => {});
      getViolationsByType().then(setByType).catch(() => {});
    };
    const onTelemetry = (t) => {
      setCameras((prev) => {
        const cam = prev.find((c) => c.cameraId === t.cameraId);
        if (!cam || cam.congestionLevel === t.congestionLevel) return prev; // nothing changed: no re-render
        return prev.map((c) => (c.cameraId === t.cameraId ? { ...c, congestionLevel: t.congestionLevel } : c));
      });
      refresh();
    };
    socket.on("camera:telemetry", onTelemetry);
    socket.on("violation:new", refresh);
    return () => {
      socket.off("camera:telemetry", onTelemetry);
      socket.off("violation:new", refresh);
    };
  }, []);

  /* Browser-side AI detection (TensorFlow.js) */
  const engine = useMemo(() => new DetectionEngine(), []);
  const [aiEnabled, setAiEnabled] = useState(
    () => localStorage.getItem("trafficAiEnabled") !== "false"
  );

  // Only officers and admins run detection (it posts violations); viewers are read-only.
  const canDetect = hasRole("officer", "admin");

  useEffect(() => {
    localStorage.setItem("trafficAiEnabled", String(aiEnabled));
    if (aiEnabled && canDetect) engine.start();
    else engine.stop();
    return () => engine.stop();
  }, [aiEnabled, canDetect, engine]);

  /* =======================================================
     DATA
  ======================================================= */

  const [
    cameras,
    setCameras,
  ] = useState([]);

  const [
    violations,
    setViolations,
  ] = useState([]);

  const [
    summary,
    setSummary,
  ] = useState(null);

  const [
    trends,
    setTrends,
  ] = useState([]);

  const [
    byType,
    setByType,
  ] = useState([]);

  const [
    latestByCamera,
    setLatestByCamera,
  ] = useState({});

  /* =======================================================
     SETTINGS
  ======================================================= */

  const [
    settings,
    setSettings,
  ] = useState(() => {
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

  /* =======================================================
     CAMERA STATES
  ======================================================= */

  const [
    cameraStates,
    setCameraStates,
  ] = useState(() => {
    try {
      const saved =
        localStorage.getItem(
          "trafficCameraStates"
        );

      return saved
        ? JSON.parse(saved)
        : {};
    } catch {
      return {};
    }
  });

  /* =======================================================
     LOAD DATA
  ======================================================= */

  const loadAll =
    useCallback(
      async () => {
        try {
          const [
            camerasData,
            violationsData,
            summaryData,
            trendsData,
            byTypeData,
          ] =
            await Promise.all([
              getCameras(),

              getViolations({
                limit: 100,
              }),

              getSummary(),

              getViolationTrends(
                24
              ),

              getViolationsByType(),
            ]);

          setCameras(
            camerasData
          );

          setViolations(
            violationsData.items
          );

          setSummary(
            summaryData
          );

          setTrends(
            trendsData
          );

          setByType(
            byTypeData
          );

          /* ---------------------------------------------
             Initialize camera states
          --------------------------------------------- */

          setCameraStates(
            (previous) => {
              const next = {
                ...previous,
              };

              camerasData.forEach(
                (camera) => {
                  if (
                    next[
                      camera.cameraId
                    ] ===
                    undefined
                  ) {
                    next[
                      camera.cameraId
                    ] =
                      camera.status ===
                      "online";
                  }
                }
              );

              localStorage.setItem(
                "trafficCameraStates",
                JSON.stringify(
                  next
                )
              );

              return next;
            }
          );
        } catch (error) {
          console.error(
            "Failed to load dashboard data:",
            error
          );
        }
      },
      []
    );

  /* =======================================================
     INITIAL LOAD
  ======================================================= */

  useEffect(() => {
    loadAll();

    const poll =
      setInterval(
        loadAll,
        30000
      );

    return () =>
      clearInterval(poll);
  }, [loadAll]);

  /* =======================================================
     SETTINGS CHANGE
  ======================================================= */

  useEffect(() => {
    function handleSettingsChange(
      event
    ) {
      if (
        event.detail
      ) {
        setSettings(
          event.detail
        );

        return;
      }

      try {
        const saved =
          localStorage.getItem(
            "trafficSettings"
          );

        setSettings(
          saved
            ? {
                ...DEFAULT_SETTINGS,
                ...JSON.parse(
                  saved
                ),
              }
            : DEFAULT_SETTINGS
        );
      } catch {
        setSettings(
          DEFAULT_SETTINGS
        );
      }
    }

    window.addEventListener(
      "trafficSettingsChanged",
      handleSettingsChange
    );

    return () => {
      window.removeEventListener(
        "trafficSettingsChanged",
        handleSettingsChange
      );
    };
  }, []);

  /* =======================================================
     SOCKET.IO
  ======================================================= */

  useEffect(() => {
    function onNewViolation(
      violation
    ) {
      let currentSettings =
        DEFAULT_SETTINGS;

      try {
        const saved =
          localStorage.getItem(
            "trafficSettings"
          );

        if (saved) {
          currentSettings = {
            ...DEFAULT_SETTINGS,
            ...JSON.parse(
              saved
            ),
          };
        }
      } catch {
        currentSettings =
          DEFAULT_SETTINGS;
      }

      if (
        currentSettings
          .automaticAlerts ===
        false
      ) {
        return;
      }

      setViolations(
        (previous) =>
          [
            violation,
            ...previous,
          ].slice(0, 100)
      );

      setSummary(
        (previous) =>
          previous
            ? {
                ...previous,
                activeViolations:
                  (previous.activeViolations ||
                    0) + 1,
              }
            : previous
      );

      const cameraId =
        violation.camera
          ?.cameraId;

      if (cameraId) {
        setLatestByCamera(
          (previous) => ({
            ...previous,
            [cameraId]:
              TYPE_LABELS[
                violation.type
              ] ||
              violation.type,
          })
        );

        setTimeout(() => {
          setLatestByCamera(
            (previous) => {
              const next = {
                ...previous,
              };

              delete next[
                cameraId
              ];

              return next;
            }
          );
        }, 6000);
      }
    }

    function onUpdatedViolation(
      violation
    ) {
      setViolations(
        (previous) =>
          previous.map(
            (item) =>
              item._id ===
              violation._id
                ? violation
                : item
          )
      );
    }

    socket.on(
      "violation:new",
      onNewViolation
    );

    socket.on(
      "violation:updated",
      onUpdatedViolation
    );

    return () => {
      socket.off(
        "violation:new",
        onNewViolation
      );

      socket.off(
        "violation:updated",
        onUpdatedViolation
      );
    };
  }, []);

  /* =======================================================
     CAMERA ON/OFF
  ======================================================= */

  function handleToggleCamera(
    cameraId
  ) {
    setCameraStates(
      (previous) => {
        const currentlyEnabled =
          previous[
            cameraId
          ] !== false;

        const updated = {
          ...previous,
          [cameraId]:
            !currentlyEnabled,
        };

        localStorage.setItem(
          "trafficCameraStates",
          JSON.stringify(
            updated
          )
        );

        return updated;
      }
    );
  }

  /* =======================================================
     REVIEW VIOLATION
  ======================================================= */

  async function handleReview(
    id,
    status
  ) {
    try {
      const updated =
        await reviewViolation(
          id,
          {
            status,
            reviewedBy:
              "Admin Control",
          }
        );

      setViolations(
        (previous) =>
          previous.map(
            (item) =>
              item._id === id
                ? updated
                : item
          )
      );

      setSummary(
        (previous) =>
          previous
            ? {
                ...previous,
                activeViolations:
                  Math.max(
                    0,
                    (previous.activeViolations ||
                      0) - 1
                  ),
              }
            : previous
      );
    } catch (error) {
      console.error(
        "Failed to review violation:",
        error
      );
    }
  }

  /* =======================================================
     SEARCH LOGIC
  ======================================================= */

  const normalizedSearch =
    searchQuery
      .trim()
      .toLowerCase();

  /* -------------------------------------------------------
     FILTER CAMERAS
  ------------------------------------------------------- */

  const filteredCameras =
    normalizedSearch
      ? cameras.filter(
          (camera) => {
            const searchableText =
              [
                camera.cameraId,
                camera.name,
                camera.location,
                camera.status,
                camera.congestionLevel,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return searchableText.includes(
              normalizedSearch
            );
          }
        )
      : cameras;

  /* -------------------------------------------------------
     FILTER VIOLATIONS
  ------------------------------------------------------- */

  const filteredViolations =
    normalizedSearch
      ? violations.filter(
          (violation) => {
            const searchableText =
              [
                violation.violationCode,

                violation.type,

                TYPE_LABELS[
                  violation.type
                ],

                violation.severity,

                violation.camera
                  ?.cameraId,

                violation.camera
                  ?.name,

                violation.cameraLabel,

                violation.vehicle
                  ?.vehicleType,

                violation.vehicle
                  ?.plateNumber,

                violation.status,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return searchableText.includes(
              normalizedSearch
            );
          }
        )
      : violations;

  const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };
  const priorityScore = (v) =>
    (v.status === "pending_review" ? 1000 : 0) +
    (v.risk?.score || 0) * 2 +
    (SEVERITY_RANK[v.severity] || 0) * 10;

  const sortedViolations =
    sortMode === "priority"
      ? [...filteredViolations].sort((a, b) => priorityScore(b) - priorityScore(a))
      : filteredViolations;

  /* =======================================================
     SEARCH RESULT MESSAGE
  ======================================================= */

  const hasSearch =
    normalizedSearch.length >
    0;

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div className="flex h-screen bg-transparent text-slate-200">

      {/* =================================================
          SIDEBAR
      ================================================= */}

      <Sidebar
        activeViolations={
          summary?.activeViolations ||
          0
        }
        activeSection={
          activeSection
        }
        setActiveSection={
          setActiveSection
        }
        onLogout={
          onLogout
        }
      />

      {/* =================================================
          MAIN
      ================================================= */}

      <div className="flex flex-1 flex-col overflow-hidden">

        {/* =================================================
            TOP BAR
        ================================================= */}

        <TopBar
          activeCount={
            summary?.activeViolations ||
            0
          }
          onLogout={
            onLogout
          }
          searchQuery={
            searchQuery
          }
          onSearchChange={
            setSearchQuery
          }
        />

        {/* =================================================
            CONTENT
        ================================================= */}

        <main className="flex-1 overflow-y-auto px-6 py-6">

          {/* =================================================
              SEARCH RESULT BAR
          ================================================= */}

          {hasSearch && (
            <div className="mb-5 flex items-center justify-between rounded-xl border border-signal-cyan/20 bg-signal-cyan/5 px-4 py-3">

              <div>

                <p className="text-xs font-semibold text-signal-cyan">
                  Search results
                </p>

                <p className="mt-1 text-[11px] text-slate-400">
                  Showing results for{" "}
                  <span className="font-mono text-slate-200">
                    "{searchQuery}"
                  </span>
                </p>

              </div>

              <div className="text-right text-[11px] text-slate-500">

                <span>
                  {filteredCameras.length} cameras
                </span>

                <span className="mx-2">
                  •
                </span>

                <span>
                  {filteredViolations.length} violations
                </span>

              </div>

            </div>
          )}

          {/* =================================================
              OVERVIEW
          ================================================= */}

          {activeSection ===
            "overview" && (
            <>
              {/* STAT CARDS */}

              <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

                <StatCard
                  icon={
                    AlertTriangle
                  }
                  label="Active Violations"
                  value={
                    summary?.activeViolations ??
                    "—"
                  }
                  trend="Pending human review"
                  trendTone="amber"
                  accent={{
                    bg: "bg-signal-red/10",
                    text: "text-signal-red",
                  }}
                />

                <StatCard
                  icon={
                    CameraIcon
                  }
                  label="Live Cameras"
                  value={`${summary?.liveCameras ?? "—"}/${summary?.totalCameras ?? "—"}`}
                  trend="All operational"
                  trendTone="green"
                  accent={{
                    bg: "bg-signal-cyan/10",
                    text: "text-signal-cyan",
                  }}
                />

                <StatCard
                  icon={Activity}
                  label="Congestion Level"
                  value={
                    summary?.congestionLevel ??
                    "—"
                  }
                  trend={`${summary?.criticalZones ?? 0} critical zones`}
                  trendTone="amber"
                  accent={{
                    bg: "bg-signal-amber/10",
                    text: "text-signal-amber",
                  }}
                />

                <StatCard
                  icon={Gauge}
                  label="Avg. Detection Confidence"
                  value={
                    summary
                      ? `${summary.detectionRate}%`
                      : "—"
                  }
                  trend={`${summary?.vehiclesToday?.toLocaleString?.() ?? 0} vehicles today`}
                  trendTone="cyan"
                  accent={{
                    bg: "bg-signal-green/10",
                    text: "text-signal-green",
                  }}
                />

              </div>

              {/* CAMERAS + VIOLATIONS */}

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">

                <div className="xl:col-span-2">

                  <div className="mb-3 flex items-center justify-between">

                    <h2 className="text-sm font-semibold text-slate-100">
                      Live Camera Feeds
                    </h2>

                    {canDetect && <AiDetectionToggle
                      engine={engine}
                      enabled={aiEnabled}
                      setEnabled={setAiEnabled}
                    />}

                    <span className="flex items-center gap-1.5 rounded-full bg-signal-green/10 px-2.5 py-1 text-[11px] font-medium text-signal-green ring-1 ring-signal-green/25">

                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-green" />

                      Live

                    </span>

                  </div>

                  <CameraGrid
                    cameras={
                      filteredCameras
                    }
                    latestByCamera={
                      latestByCamera
                    }
                    cameraStates={
                      cameraStates
                    }
                    settings={
                      settings
                    }
                    onToggleCamera={
                      handleToggleCamera
                    }
                    engine={aiEnabled && canDetect ? engine : null}
                  />

                </div>

                <div>

                  <div className="mb-3 flex items-center justify-between">

                    <h2 className="text-sm font-semibold text-slate-100">
                      Recent Violations
                    </h2>

                    <span className="rounded-full bg-signal-red/10 px-2.5 py-1 text-[11px] font-semibold text-signal-red ring-1 ring-signal-red/25">

                      {
                        summary?.activeViolations ??
                        0
                      }{" "}
                      Active

                    </span>

                  </div>

                  <ViolationList
                    violations={
                      filteredViolations
                    }
                    onReview={
                      handleReview
                    }
                  />

                </div>

              </div>

              {/* LIVE ANALYTICS (real time) */}

              <div className="mt-6">
                <LiveAnalytics />
              </div>

              {/* INTELLIGENCE */}

              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PatrolForecast />
                <IntegrityPanel />
              </div>

              {/* ANALYTICS */}

              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">

                <CongestionHeatmap
                  cameras={
                    cameras
                  }
                />

                <ViolationTrendChart
                  data={trends}
                />

              </div>

              <div className="mt-6">

                <ViolationsByTypeChart
                  data={byType}
                />

              </div>

            </>
          )}

          {/* =================================================
              CAMERAS PAGE
          ================================================= */}

          {activeSection ===
            "cameras" && (
            <section>

              <div className="mb-6">

                <h1 className="text-xl font-semibold text-slate-100">
                  Live Camera Feeds
                </h1>

                <p className="mt-1 text-sm text-slate-400">
                  Monitor all connected traffic cameras.
                </p>

                <div className="mt-3">
                  {canDetect && <AiDetectionToggle
                    engine={engine}
                    enabled={aiEnabled}
                    setEnabled={setAiEnabled}
                  />}
                </div>

              </div>

              <CameraGrid
                cameras={
                  filteredCameras
                }
                latestByCamera={
                  latestByCamera
                }
                cameraStates={
                  cameraStates
                }
                settings={
                  settings
                }
                onToggleCamera={
                  handleToggleCamera
                }
                engine={aiEnabled && canDetect ? engine : null}
              />

            </section>
          )}

          {/* =================================================
              VIOLATIONS PAGE
          ================================================= */}

          {activeSection ===
            "violations" && (
            <section>

              <div className="mb-6">

                <h1 className="text-xl font-semibold text-slate-100">
                  Traffic Violations
                </h1>

                <p className="mt-1 text-sm text-slate-400">
                  Review and manage detected traffic violations.
                </p>

                <div className="mt-4 inline-flex rounded-lg border border-white/5 bg-ink-800/60 p-1 text-xs">
                  {[
                    ["newest", "Newest first"],
                    ["priority", "Priority queue"],
                  ].map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() => setSortMode(mode)}
                      className={
                        "rounded-md px-3 py-1.5 font-medium transition-colors " +
                        (sortMode === mode
                          ? "bg-signal-cyan/15 text-signal-cyan"
                          : "text-slate-400 hover:text-slate-200")
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {sortMode === "priority" && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Pending items first, ranked by repeat-offender risk and severity.
                  </p>
                )}

              </div>

              <ViolationList
                violations={
                  sortedViolations
                }
                onReview={
                  handleReview
                }
              />

            </section>
          )}

          {/* =================================================
              ANALYTICS PAGE
          ================================================= */}

          {activeSection ===
            "analytics" && (
            <section>

              <div className="mb-6">

                <h1 className="text-xl font-semibold text-slate-100">
                  Traffic Analytics
                </h1>

                <p className="mt-1 text-sm text-slate-400">
                  Traffic patterns, congestion and violation trends.
                </p>

              </div>

              <div className="mb-6">
                <LiveAnalytics />
              </div>

              <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PatrolForecast />
                <OffenderTable />
              </div>

              <div className="mb-6">
                <IntegrityPanel />
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

                <CongestionHeatmap
                  cameras={
                    cameras
                  }
                />

                <ViolationTrendChart
                  data={trends}
                />

              </div>

              <div className="mt-6">

                <ViolationsByTypeChart
                  data={byType}
                />

              </div>

            </section>
          )}

          {/* =================================================
              SETTINGS PAGE
          ================================================= */}

          {activeSection ===
            "settings" && (
            <SettingsPage
              cameras={
                cameras
              }
              cameraStates={
                cameraStates
              }
              onToggleCamera={
                handleToggleCamera
              }
            />
          )}

          {activeSection === "map" && <MapView cameras={cameras} />}

          {activeSection === "challans" && <ChallanPanel />}

          {activeSection === "reports" && <ReportsPanel cameras={cameras} />}

          {activeSection === "admin" && hasRole("admin") && <AdminPanel />}

        </main>

      </div>

    </div>
  );
}