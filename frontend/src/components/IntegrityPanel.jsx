import { useEffect, useState, useCallback } from "react";
import { ShieldCheck, ShieldAlert, Link2, Loader2 } from "lucide-react";
import { getIntegrityStatus, verifyChain, demoTamper, demoRestore } from "../api/client";
import { socket } from "../api/socket";
import { classNames } from "../utils";

export default function IntegrityPanel() {
  const [status, setStatus] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const loadStatus = useCallback(() => getIntegrityStatus().then(setStatus).catch(() => {}), []);

  useEffect(() => {
    loadStatus();
    let timer;
    const onNew = () => {
      clearTimeout(timer);
      timer = setTimeout(loadStatus, 2000);
    };
    socket.on("violation:new", onNew);
    return () => {
      clearTimeout(timer);
      socket.off("violation:new", onNew);
    };
  }, [loadStatus]);

  async function run(fn) {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  }

  const handleVerify = () =>
    run(async () => {
      setNote("");
      setResult(await verifyChain());
      loadStatus();
    });

  const handleTamper = () =>
    run(async () => {
      const r = await demoTamper();
      setResult(null);
      setNote(`Edited ${r.tampered} directly in the database (plate number changed). Now run Verify.`);
      loadStatus();
    });

  const handleRestore = () =>
    run(async () => {
      const r = await demoRestore();
      setResult(null);
      setNote(`Restored ${r.restored} record(s). Run Verify again.`);
      loadStatus();
    });

  const ok = result?.ok;

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Evidence Integrity Chain</h3>
        <span className="flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-400">
          <Link2 size={11} /> SHA-256
        </span>
      </div>
      <p className="mb-4 text-[11px] text-slate-500">
        Every violation is hash-linked to the one before it. Editing or deleting any record breaks the chain.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-white/5 bg-ink-800/60 p-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Sealed records</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-100">{status?.total ?? "—"}</div>
        </div>
        <div className="rounded-lg border border-white/5 bg-ink-800/60 p-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Chain head</div>
          <div className="mt-1 truncate font-mono text-sm text-slate-300" title={status?.headHash || ""}>
            {status?.headHash ? `${status.headHash.slice(0, 12)}…` : "—"}
          </div>
        </div>
      </div>

      {result && (
        <div
          className={classNames(
            "mb-4 flex items-start gap-2 rounded-lg border p-3 text-xs",
            ok
              ? "border-signal-green/25 bg-signal-green/10 text-signal-green"
              : "border-signal-red/30 bg-signal-red/10 text-signal-red"
          )}
        >
          {ok ? <ShieldCheck size={16} className="mt-0.5 shrink-0" /> : <ShieldAlert size={16} className="mt-0.5 shrink-0" />}
          <div>
            {ok ? (
              <>
                <div className="font-semibold">Chain intact</div>
                <div className="opacity-80">
                  {result.total} records re-hashed in {result.tookMs} ms. No tampering found.
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold">Tampering detected</div>
                <div className="opacity-90">
                  Record #{result.broken.seq} ({result.broken.violationCode}): {result.broken.reason}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {note && <div className="mb-4 rounded-lg border border-white/5 bg-ink-800/60 p-3 text-xs text-slate-300">{note}</div>}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={handleVerify}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-md bg-signal-cyan/15 px-3 py-1.5 text-xs font-semibold text-signal-cyan ring-1 ring-signal-cyan/30 hover:bg-signal-cyan/25 disabled:opacity-50"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
          Verify entire chain
        </button>
        {status?.demoEnabled && (
          <>
            <button
              onClick={handleTamper}
              disabled={busy}
              className="rounded-md bg-signal-red/10 px-3 py-1.5 text-xs font-medium text-signal-red ring-1 ring-signal-red/25 hover:bg-signal-red/20 disabled:opacity-50"
              title="Demo: edit a record directly in the database"
            >
              Demo: tamper a record
            </button>
            {status.demoTamperedCount > 0 && (
              <button
                onClick={handleRestore}
                disabled={busy}
                className="rounded-md bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-50"
              >
                Restore
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
