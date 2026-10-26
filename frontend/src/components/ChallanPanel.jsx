import { useEffect, useState, useCallback } from "react";
import { getChallans, issueChallan, cancelChallan } from "../api/client";
import { hasRole, mediaUrl } from "../auth";
import { TYPE_LABELS, classNames } from "../utils";

const STATUS = {
  draft: "bg-signal-amber/15 text-signal-amber ring-signal-amber/30",
  issued: "bg-signal-green/15 text-signal-green ring-signal-green/30",
  cancelled: "bg-slate-500/15 text-slate-400 ring-slate-400/30",
};
const errText = (e) => e.response?.data?.error || e.message;

export default function ChallanPanel() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState(null);
  const canIssue = hasRole("officer", "admin");

  const load = useCallback(
    () => getChallans({ status: status || undefined }).then(setRows).catch((e) => setMsg({ bad: true, text: errText(e) })),
    [status]
  );
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn, id, okText) {
    try {
      await fn(id);
      setMsg({ text: okText });
      load();
    } catch (e) {
      setMsg({ bad: true, text: errText(e) });
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Challans</h1>
          <p className="mt-1 text-sm text-slate-400">
            A draft is created automatically when an officer verifies a violation. Nothing is issued until an officer approves it.
          </p>
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-md bg-ink-800 px-2.5 py-1.5 text-xs text-slate-200 ring-1 ring-white/10">
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="issued">Issued</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      {msg && <div className={classNames("mb-3 text-xs", msg.bad ? "text-signal-red" : "text-signal-green")}>{msg.text}</div>}

      <div className="overflow-x-auto rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">Challan</th>
              <th className="pr-3">Violation</th>
              <th className="pr-3">Vehicle</th>
              <th className="pr-3">Camera</th>
              <th className="pr-3">Fine</th>
              <th className="pr-3">Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c._id} className="border-t border-white/5 align-middle">
                <td className="py-2 pr-3">
                  <div className="font-mono text-slate-200">{c.challanNo}</div>
                  <div className="text-[10px] text-slate-500">{new Date(c.createdAt).toLocaleString()}</div>
                </td>
                <td className="pr-3 text-slate-300">{TYPE_LABELS[c.type] || c.type}</td>
                <td className="pr-3 font-mono text-slate-300">{c.plateNumber || <span className="text-slate-600">plate not read</span>}</td>
                <td className="pr-3 text-slate-400">{c.cameraLabel}</td>
                <td className="pr-3 font-mono text-slate-200">{c.currency} {c.amount.toLocaleString("en-IN")}</td>
                <td className="pr-3">
                  <span className={classNames("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1", STATUS[c.status])}>{c.status}</span>
                  {c.issuedBy && <div className="mt-0.5 text-[10px] text-slate-600">by {c.issuedBy}</div>}
                </td>
                <td className="space-x-3 whitespace-nowrap text-right">
                  <a href={mediaUrl(`/api/challans/${c._id}/pdf`)} target="_blank" rel="noreferrer" className="text-signal-cyan hover:underline">PDF</a>
                  {canIssue && c.status === "draft" && (
                    <button className="text-signal-green hover:underline" onClick={() => act(issueChallan, c._id, `Issued ${c.challanNo}`)}>issue</button>
                  )}
                  {hasRole("admin") && c.status !== "cancelled" && (
                    <button className="text-slate-500 hover:text-slate-300" onClick={() => window.confirm("Cancel this challan?") && act(cancelChallan, c._id, "Cancelled")}>cancel</button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">No challans yet. Verify a violation to create a draft.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[11px] text-slate-600">
        Fine amounts are editable demo defaults (FINES_JSON in backend/.env). Payment and owner lookup are not part of this system.
      </p>
    </div>
  );
}
