import { useState } from "react";
import { MapPin, Clock, Check, X, ChevronDown, ShieldCheck, ShieldAlert, Repeat } from "lucide-react";
import { SEVERITY_STYLES, TYPE_LABELS, timeAgo, classNames } from "../utils";
import { verifyViolation } from "../api/client";
import { mediaUrl, hasRole } from "../auth";


const RISK_STYLES = {
  habitual: "bg-signal-red/15 text-signal-red ring-signal-red/30",
  high: "bg-signal-amber/15 text-signal-amber ring-signal-amber/30",
  watch: "bg-signal-cyan/15 text-signal-cyan ring-signal-cyan/30",
  low: "bg-slate-500/15 text-slate-300 ring-slate-400/30",
};

export default function ViolationCard({ violation, onReview }) {
  const sev = SEVERITY_STYLES[violation.severity] || SEVERITY_STYLES.low;
  const [showWhy, setShowWhy] = useState(false);
  const [seal, setSeal] = useState(null); // null | "checking" | {valid, reason}

  const steps = violation.explanation?.steps || [];
  const risk = violation.risk;
  const showRisk = risk && (risk.count > 1 || risk.level !== "low");

  async function handleVerifySeal() {
    setSeal("checking");
    try {
      setSeal(await verifyViolation(violation._id));
    } catch {
      setSeal({ valid: false, reason: "Could not reach the server" });
    }
  }

  return (
    <div className="rounded-lg border border-white/5 bg-ink-800/60 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className={classNames("mt-1.5 h-2 w-2 shrink-0 rounded-full", sev.text.replace("text-", "bg-"))} />
          <div>
            <div className="text-sm font-semibold text-slate-100">
              {TYPE_LABELS[violation.type] || violation.type}
            </div>
            <div className="font-mono text-xs text-slate-400">
              {violation.violationCode}
              {violation.vehicle?.plateNumber && ` · ${violation.vehicle.plateNumber}`}
            </div>
          </div>
        </div>
        <span
          className={classNames(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1",
            sev.bg,
            sev.text,
            sev.ring
          )}
        >
          {sev.label}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="flex items-center gap-1">
          <MapPin size={12} /> {violation.camera?.name || violation.cameraLabel}
        </span>
        <span className="flex items-center gap-1">
          <Clock size={12} /> {timeAgo(violation.occurredAt)}
        </span>
      </div>

      {violation.evidence?.imageUrl && (
        <a
          href={mediaUrl(violation.evidence.imageUrl)}
          target="_blank"
          rel="noreferrer"
          className="mt-2.5 block overflow-hidden rounded-md border border-white/5"
          title="Open evidence frame"
        >
          <img
            src={mediaUrl(violation.evidence.imageUrl)}
            alt="Evidence frame"
            loading="lazy"
            className="h-28 w-full object-cover"
          />
        </a>
      )}

      {violation.evidence?.clipUrl && (
        <video
          src={mediaUrl(violation.evidence.clipUrl)}
          controls
          preload="none"
          className="mt-2.5 h-36 w-full rounded-md border border-white/5 bg-black object-contain"
          title="Evidence clip (about 5 seconds before and after)"
        />
      )}

      {showRisk && (
        <div
          className={classNames(
            "mt-2.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1",
            RISK_STYLES[risk.level]
          )}
          title="Repeat-offender risk score based on this vehicle's violation history"
        >
          <Repeat size={11} />
          Risk {risk.score} · <span className="capitalize">{risk.level}</span> · {risk.count} on record
        </div>
      )}

      {/* Explainable AI */}
      {steps.length > 0 && (
        <div className="mt-2.5">
          <button
            onClick={() => setShowWhy((v) => !v)}
            className="flex items-center gap-1 text-[11px] font-medium text-signal-cyan hover:text-signal-cyan/80"
          >
            <ChevronDown size={13} className={classNames("transition-transform", showWhy && "rotate-180")} />
            Why was this flagged?
          </button>

          {showWhy && (
            <div className="mt-2 rounded-md border border-white/5 bg-ink-900/60 p-3">
              <p className="mb-2.5 text-xs text-slate-300">{violation.explanation.summary}</p>
              <ol className="relative space-y-2.5 border-l border-white/10 pl-4">
                {steps.map((s, i) => {
                  const last = i === steps.length - 1;
                  return (
                    <li key={i} className="relative">
                      <span
                        className={classNames(
                          "absolute -left-[21px] top-1 h-2 w-2 rounded-full ring-2 ring-ink-900",
                          last ? "bg-signal-amber" : "bg-signal-cyan"
                        )}
                      />
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-[10px] text-slate-500">+{s.t}s</span>
                        <span className="text-xs font-medium text-slate-200">{s.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{s.detail}</div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Evidence seal */}
      {violation.integrity?.hash && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-mono text-slate-500" title={violation.integrity.hash}>
            seal #{violation.integrity.seq} · {violation.integrity.hash.slice(0, 8)}…
          </span>
          {seal === null && (
            <button onClick={handleVerifySeal} className="text-signal-cyan hover:underline">
              Verify evidence
            </button>
          )}
          {seal === "checking" && <span className="text-slate-500">checking…</span>}
          {seal && seal !== "checking" && (
            <span
              className={classNames(
                "flex items-center gap-1 font-medium",
                seal.valid ? "text-signal-green" : "text-signal-red"
              )}
              title={seal.reason || ""}
            >
              {seal.valid ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
              {seal.valid ? "Evidence intact" : `Tampered: ${seal.reason}`}
            </span>
          )}
        </div>
      )}

      {violation.status === "pending_review" && onReview && hasRole("officer", "admin") && (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => onReview(violation._id, "verified")}
            className="flex items-center gap-1 rounded-md bg-signal-green/10 px-2.5 py-1 text-xs font-medium text-signal-green ring-1 ring-signal-green/25 hover:bg-signal-green/20"
          >
            <Check size={13} /> Verify
          </button>
          <button
            onClick={() => onReview(violation._id, "rejected")}
            className="flex items-center gap-1 rounded-md bg-signal-red/10 px-2.5 py-1 text-xs font-medium text-signal-red ring-1 ring-signal-red/25 hover:bg-signal-red/20"
          >
            <X size={13} /> Dismiss
          </button>
        </div>
      )}

      {violation.status !== "pending_review" && (
        <div className="mt-3 text-[11px] font-medium capitalize text-slate-500">
          {violation.status.replace("_", " ")}
        </div>
      )}
    </div>
  );
}
