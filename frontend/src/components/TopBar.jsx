import {
  Search,
  Bell,
  Clock3,
  AlertTriangle,
  X,
  LogOut,
  ShieldCheck,
} from "lucide-react";

import { useState } from "react";
import { getUser } from "../auth";

/* =========================================================
   TOP BAR
========================================================= */

export default function TopBar({
  activeCount,
  onLogout,
  searchQuery,
  onSearchChange,
}) {
  const [
    showNotifications,
    setShowNotifications,
  ] = useState(false);

  const [
    showProfile,
    setShowProfile,
  ] = useState(false);

  /* =======================================================
     DEMO NOTIFICATIONS
  ======================================================= */

  const notifications = [
    {
      id: 1,
      title: "No Helmet Detected",
      camera: "CAM-001",
      location: "SG Highway Junction",
      time: "Just now",
      type: "danger",
    },
    {
      id: 2,
      title: "Wrong Side Driving",
      camera: "CAM-002",
      location: "CG Road Signal",
      time: "2 min ago",
      type: "warning",
    },
    {
      id: 3,
      title: "Stop-Line Violation",
      camera: "CAM-003",
      location: "Ashram Road",
      time: "4 min ago",
      type: "danger",
    },
    {
      id: 4,
      title: "Overspeeding Detected",
      camera: "CAM-004",
      location: "SP Ring Road",
      time: "7 min ago",
      type: "warning",
    },
    {
      id: 5,
      title: "Red Light Violation",
      camera: "CAM-005",
      location: "Iscon Cross Road",
      time: "10 min ago",
      type: "danger",
    },
  ];

  /* =======================================================
     LOGOUT
  ======================================================= */

  function handleLogout() {
    setShowProfile(false);

    localStorage.removeItem(
      "trafficUser"
    );

    if (onLogout) {
      onLogout();
    }
  }

  return (
    <div className="relative flex items-center gap-4 border-b border-white/5 bg-ink-950/40 px-6 py-4">

      {/* =================================================
          SEARCH
      ================================================= */}

      <div className="relative max-w-md flex-1">

        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
        />

        <input
          type="text"
          value={
            searchQuery || ""
          }
          onChange={(e) =>
            onSearchChange(
              e.target.value
            )
          }
          placeholder="Search cameras, violations, locations…"
          className="w-full rounded-lg border border-white/5 bg-ink-800/60 py-2 pl-9 pr-9 text-sm text-slate-200 placeholder:text-slate-500 outline-none transition focus:border-signal-cyan/40 focus:ring-1 focus:ring-signal-cyan/30"
        />

        {/* CLEAR SEARCH */}

        {searchQuery && (
          <button
            type="button"
            title="Clear search"
            aria-label="Clear search"
            onClick={() =>
              onSearchChange("")
            }
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition hover:text-slate-200"
          >
            <X size={15} />
          </button>
        )}

      </div>

      {/* =================================================
          RIGHT SIDE
      ================================================= */}

      <div className="ml-auto flex items-center gap-3">

        {/* SYSTEM STATUS */}

        <div className="hidden items-center gap-1.5 rounded-full bg-signal-green/10 px-3 py-1.5 text-xs font-medium text-signal-green ring-1 ring-signal-green/25 sm:flex">

          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal-green" />

          All Systems Active

        </div>

        {/* =================================================
            NOTIFICATIONS
        ================================================= */}

        <button
          type="button"
          title="Notifications"
          aria-label="Notifications"
          onClick={() => {
            setShowNotifications(
              !showNotifications
            );

            setShowProfile(
              false
            );
          }}
          className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
        >

          <Bell size={17} />

          {activeCount >
            0 && (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-signal-red" />
          )}

        </button>

        {/* ACTIVE ALERTS */}

        <div className="hidden items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 md:flex">

          <Clock3 size={13} />

          {activeCount} Active Alerts

        </div>

        {/* =================================================
            TOP ADMIN BUTTON
        ================================================= */}

        <button
          type="button"
          title="Admin Account"
          aria-label="Admin Account"
          onClick={() => {
            setShowProfile(
              !showProfile
            );

            setShowNotifications(
              false
            );
          }}
          className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-signal-cyan to-signal-amber text-xs font-bold text-ink-950 transition-transform hover:scale-105"
        >
          AC
        </button>

      </div>

      {/* =================================================
          NOTIFICATION POPUP
      ================================================= */}

      {showNotifications && (
        <div className="absolute right-20 top-[68px] z-50 w-[360px] overflow-hidden rounded-xl border border-white/10 bg-ink-900 shadow-2xl">

          <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">

            <div>

              <h3 className="text-sm font-semibold text-slate-100">
                Notifications
              </h3>

              <p className="mt-0.5 text-[11px] text-slate-500">
                Recent traffic violations
              </p>

            </div>

            <button
              type="button"
              title="Close"
              aria-label="Close notifications"
              onClick={() =>
                setShowNotifications(
                  false
                )
              }
              className="rounded-md p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
            >
              <X size={15} />
            </button>

          </div>

          <div className="max-h-[360px] overflow-y-auto">

            {notifications.map(
              (
                notification
              ) => (
                <div
                  key={
                    notification.id
                  }
                  className="border-b border-white/5 px-4 py-3 transition-colors hover:bg-white/[0.03]"
                >

                  <div className="flex gap-3">

                    <div
                      className={
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg " +
                        (notification.type ===
                        "danger"
                          ? "bg-signal-red/10"
                          : "bg-signal-amber/10")
                      }
                    >

                      <AlertTriangle
                        size={15}
                        className={
                          notification.type ===
                          "danger"
                            ? "text-signal-red"
                            : "text-signal-amber"
                        }
                      />

                    </div>

                    <div className="min-w-0 flex-1">

                      <p className="text-xs font-semibold text-slate-200">
                        {
                          notification.title
                        }
                      </p>

                      <p className="mt-1 text-[11px] text-slate-400">
                        {
                          notification.camera
                        }
                        {" • "}
                        {
                          notification.location
                        }
                      </p>

                      <p className="mt-1 text-[10px] text-slate-600">
                        {
                          notification.time
                        }
                      </p>

                    </div>

                  </div>

                </div>
              )
            )}

          </div>

          <div className="border-t border-white/5 px-4 py-3">

            <button
              type="button"
              onClick={() =>
                setShowNotifications(
                  false
                )
              }
              className="w-full rounded-lg py-2 text-xs font-medium text-signal-cyan transition-colors hover:bg-signal-cyan/5"
            >
              Mark all as read
            </button>

          </div>

        </div>
      )}

      {/* =================================================
          TOP ADMIN POPUP
      ================================================= */}

      {showProfile && (
        <div className="absolute right-6 top-[68px] z-50 w-60 overflow-hidden rounded-xl border border-white/10 bg-ink-900 shadow-2xl">

          <div className="border-b border-white/5 px-4 py-4">

            <div className="flex items-center gap-3">

              <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-signal-cyan to-signal-amber text-xs font-bold text-ink-950">
                AC
              </div>

              <div>

                <p className="text-sm font-semibold text-slate-100">
                  {getUser()?.name || "User"}
                </p>

                <p className="text-[11px] text-slate-500">
                  <span className="capitalize">{getUser()?.role || ""}</span>
                </p>

              </div>

            </div>

          </div>

          <div className="px-3 py-2">

            <div className="flex items-center gap-2 rounded-lg px-2 py-2">

              <ShieldCheck
                size={15}
                className="text-signal-green"
              />

              <span className="text-xs text-slate-300">
                Authorized Access
              </span>

              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-signal-green" />

            </div>

          </div>

          <div className="border-t border-white/5 p-2">

            <button
              type="button"
              onClick={
                handleLogout
              }
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-signal-red transition-colors hover:bg-signal-red/10"
            >

              <LogOut
                size={15}
              />

              Sign Out

            </button>

          </div>

        </div>
      )}

    </div>
  );
}