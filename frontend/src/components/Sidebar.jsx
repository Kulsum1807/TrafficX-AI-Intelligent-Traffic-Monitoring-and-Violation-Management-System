import { useState } from "react";

import {
  LayoutGrid,
  Camera,
  ShieldAlert,
  BarChart3,
  Settings,
  X,
  LogOut,
  ShieldCheck,
  Map as MapIcon,
  Users,
  ReceiptText,
  FileDown,
} from "lucide-react";
import { getUser } from "../auth";

/* =========================================================
   NAVIGATION
========================================================= */

const NAV = [
  {
    icon: LayoutGrid,
    label: "Overview",
    id: "overview",
  },
  {
    icon: Camera,
    label: "Cameras",
    id: "cameras",
  },
  {
    icon: ShieldAlert,
    label: "Violations",
    id: "violations",
  },
  {
    icon: ReceiptText,
    label: "Challans",
    id: "challans",
  },
  {
    icon: MapIcon,
    label: "Map",
    id: "map",
  },
  {
    icon: FileDown,
    label: "Reports",
    id: "reports",
  },
  {
    icon: BarChart3,
    label: "Analytics",
    id: "analytics",
  },
  {
    icon: Users,
    label: "Admin",
    id: "admin",
    adminOnly: true,
  },
  {
    icon: Settings,
    label: "Settings",
    id: "settings",
  },
];

/* =========================================================
   SIDEBAR
========================================================= */

export default function Sidebar({
  activeViolations,
  activeSection,
  setActiveSection,
  onLogout,
}) {
  const [showProfile, setShowProfile] =
    useState(false);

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
    <aside className="relative hidden w-[76px] shrink-0 flex-col items-center border-r border-white/5 bg-ink-950/60 py-5 md:flex">

      {/* =================================================
          NAVIGATION

          The old camera/logo button has been removed.
          Overview is now represented only by the grid icon.
      ================================================= */}

      <nav className="flex flex-1 flex-col items-center gap-3">

        {NAV.filter((n) => !n.adminOnly || getUser()?.role === "admin").map(
          ({
            icon: Icon,
            label,
            id,
          }) => {
            const active =
              activeSection === id;

            return (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => {
                  setShowProfile(false);

                  setActiveSection(
                    id
                  );
                }}
                className={
                  "group relative grid h-11 w-11 place-items-center rounded-xl transition-all duration-200 " +
                  (active
                    ? "bg-signal-cyan/10 text-signal-cyan ring-1 ring-signal-cyan/25 shadow-lg shadow-signal-cyan/5"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200")
                }
              >
                <Icon
                  size={19}
                  strokeWidth={
                    active
                      ? 2.2
                      : 1.8
                  }
                />

                {/* VIOLATION COUNT */}

                {id ===
                  "violations" &&
                  activeViolations >
                    0 && (
                    <span className="absolute -right-2 -top-2 grid h-6 min-w-6 place-items-center rounded-full bg-signal-red px-1 text-[10px] font-bold text-white shadow-lg">
                      {activeViolations}
                    </span>
                  )}
              </button>
            );
          }
        )}

      </nav>

      {/* =================================================
          ADMIN ACCOUNT
      ================================================= */}

      <button
        type="button"
        title="Admin Control"
        aria-label="Admin Control"
        onClick={() =>
          setShowProfile(
            !showProfile
          )
        }
        className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-signal-cyan to-signal-amber text-xs font-bold text-ink-950 transition-transform hover:scale-105"
      >
        AC
      </button>

      {/* =================================================
          ADMIN PROFILE POPUP
      ================================================= */}

      {showProfile && (
        <div className="absolute bottom-5 left-[64px] z-[100] w-72 overflow-hidden rounded-xl border border-white/10 bg-ink-900 shadow-2xl">

          {/* PROFILE HEADER */}

          <div className="flex items-center justify-between border-b border-white/5 px-4 py-4">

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

            <button
              type="button"
              title="Close"
              aria-label="Close profile menu"
              onClick={() =>
                setShowProfile(
                  false
                )
              }
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white/5 hover:text-slate-200"
            >
              <X size={15} />
            </button>

          </div>

          {/* AUTHORIZED ACCESS */}

          <div className="border-b border-white/5 px-3 py-2">

            <div className="flex items-center gap-2 rounded-lg px-2 py-3">

              <ShieldCheck
                size={16}
                className="text-signal-green"
              />

              <span className="text-xs text-slate-300">
                Authorized Access
              </span>

              <span className="ml-auto h-1.5 w-1.5 animate-pulse rounded-full bg-signal-green" />

            </div>

          </div>

          {/* SIGN OUT */}

          <div className="p-2">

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

    </aside>
  );
}