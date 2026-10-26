import { useEffect, useState, useCallback } from "react";
import { getUsers, createUser, updateUser, getAudit, getAlertStatus, sendTestAlert } from "../api/client";
import { getUser } from "../auth";
import { classNames } from "../utils";

const ROLE_STYLE = {
  admin: "bg-signal-red/15 text-signal-red ring-signal-red/30",
  officer: "bg-signal-cyan/15 text-signal-cyan ring-signal-cyan/30",
  viewer: "bg-slate-500/15 text-slate-300 ring-slate-400/30",
};

const errText = (e) => e.response?.data?.error || e.message;

function Users() {
  const me = getUser();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: "", name: "", password: "", role: "officer" });
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => getUsers().then(setUsers).catch((e) => setMsg({ bad: true, text: errText(e) })), []);
  useEffect(() => {
    load();
  }, [load]);

  async function add(e) {
    e.preventDefault();
    try {
      await createUser(form);
      setForm({ username: "", name: "", password: "", role: "officer" });
      setMsg({ text: "User created" });
      load();
    } catch (err) {
      setMsg({ bad: true, text: errText(err) });
    }
  }

  async function change(id, body) {
    try {
      await updateUser(id, body);
      setMsg({ text: "Saved" });
      load();
    } catch (err) {
      setMsg({ bad: true, text: errText(err) });
    }
  }

  const input = "rounded-md bg-ink-800 px-2.5 py-1.5 text-xs text-slate-200 ring-1 ring-white/10 placeholder:text-slate-600";

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <h3 className="mb-1 text-sm font-semibold text-slate-100">Users and roles</h3>
      <p className="mb-4 text-[11px] text-slate-500">
        Admin: everything. Officer: review violations and run detection. Viewer: read-only.
      </p>

      <form onSubmit={add} className="mb-4 flex flex-wrap gap-2">
        <input className={input} placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        <input className={input} placeholder="full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className={input} placeholder="password (8+ chars)" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <select className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="officer">officer</option>
          <option value="viewer">viewer</option>
          <option value="admin">admin</option>
        </select>
        <button className="rounded-md bg-signal-cyan/15 px-3 py-1.5 text-xs font-semibold text-signal-cyan ring-1 ring-signal-cyan/30 hover:bg-signal-cyan/25">
          Add user
        </button>
      </form>
      {msg && <div className={classNames("mb-3 text-xs", msg.bad ? "text-signal-red" : "text-signal-green")}>{msg.text}</div>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">User</th>
              <th className="pr-3">Role</th>
              <th className="pr-3">Last login</th>
              <th className="pr-3">Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const self = String(u.id) === String(me?.id);
              return (
                <tr key={u.id} className="border-t border-white/5">
                  <td className="py-2 pr-3">
                    <div className="font-medium text-slate-200">{u.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{u.username}</div>
                  </td>
                  <td className="pr-3">
                    <select
                      value={u.role}
                      disabled={self}
                      onChange={(e) => change(u.id, { role: e.target.value })}
                      className={classNames("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", ROLE_STYLE[u.role])}
                    >
                      <option value="admin">admin</option>
                      <option value="officer">officer</option>
                      <option value="viewer">viewer</option>
                    </select>
                  </td>
                  <td className="pr-3 text-slate-400">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "never"}</td>
                  <td className="pr-3">{u.active ? <span className="text-signal-green">active</span> : <span className="text-signal-red">disabled</span>}</td>
                  <td className="space-x-3 whitespace-nowrap text-right">
                    <button
                      className="text-signal-cyan hover:underline"
                      onClick={() => {
                        const pw = window.prompt(`New password for ${u.username} (8+ characters):`);
                        if (pw) change(u.id, { password: pw });
                      }}
                    >
                      reset password
                    </button>
                    {!self && (
                      <button className="text-slate-400 hover:text-slate-200" onClick={() => change(u.id, { active: !u.active })}>
                        {u.active ? "disable" : "enable"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditLog() {
  const [rows, setRows] = useState([]);
  const [action, setAction] = useState("");
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      getAudit({ limit: 150, action: action || undefined })
        .then((r) => {
          setRows(r);
          setError(null);
        })
        .catch((e) => setError(errText(e))),
    [action]
  );
  useEffect(() => {
    load();
  }, [load]);

  const actions = [
    "login", "login_failed", "login_blocked", "violation_created", "violation_verified", "violation_dismissed",
    "integrity_verified", "user_created", "user_updated", "password_changed", "camera_created", "camera_updated",
    "camera_deleted", "stream_started", "demo_tamper", "demo_restore", "challan_drafted", "challan_issued",
    "challan_cancelled", "report_exported", "alert_test",
  ];

  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">Audit log</h3>
        <div className="flex items-center gap-2">
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="rounded-md bg-ink-800 px-2 py-1 text-xs text-slate-200 ring-1 ring-white/10"
          >
            <option value="">All actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <button onClick={load} className="rounded-md bg-white/5 px-2.5 py-1 text-xs text-slate-300 ring-1 ring-white/10 hover:bg-white/10">
            Refresh
          </button>
        </div>
      </div>
      <p className="mb-4 text-[11px] text-slate-500">Who did what, and when. Entries cannot be edited or deleted through the app.</p>
      {error && <div className="mb-3 text-xs text-signal-red">{error}</div>}

      <div className="max-h-[50vh] overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-ink-850 text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">Time</th>
              <th className="pr-3">User</th>
              <th className="pr-3">Action</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r._id} className="border-t border-white/5 align-top">
                <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-[11px] text-slate-500">{new Date(r.at).toLocaleString()}</td>
                <td className="pr-3 text-slate-300">{r.username}{r.role ? <span className="text-slate-600"> ({r.role})</span> : null}</td>
                <td className="pr-3 font-medium text-slate-200">{r.action}</td>
                <td className="break-all font-mono text-[11px] text-slate-500">
                  {Object.entries(r.details || {}).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}=${v}`).join("  ")}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !error && (
              <tr><td colSpan={4} className="py-6 text-center text-slate-500">No entries yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AlertsCard() {
  const [status, setStatus] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    getAlertStatus().then(setStatus).catch(() => {});
  }, []);
  async function test() {
    setMsg(null);
    try {
      const r = await sendTestAlert();
      setMsg({ text: `Email: ${r.email}. SMS: ${r.sms}.` });
    } catch (e) {
      setMsg({ bad: true, text: errText(e) });
    }
  }
  const pill = (on) => (on ? "text-signal-green" : "text-slate-500");
  return (
    <div className="rounded-2xl border border-white/5 bg-ink-850/70 p-5 shadow-panel">
      <h3 className="mb-1 text-sm font-semibold text-slate-100">Alerts</h3>
      <p className="mb-3 text-[11px] text-slate-500">
        Email and SMS go to the control-room recipients set in backend/.env, for these types: {status?.types?.join(", ") || "..."}.
      </p>
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className={pill(status?.email)}>Email: {status?.email ? "configured" : "not configured"}</span>
        <span className={pill(status?.sms)}>SMS: {status?.sms ? "configured" : "not configured"}</span>
        <button onClick={test} className="rounded-md bg-signal-cyan/15 px-3 py-1.5 font-semibold text-signal-cyan ring-1 ring-signal-cyan/30 hover:bg-signal-cyan/25">
          Send test alert
        </button>
      </div>
      {msg && <div className={classNames("mt-3 text-xs", msg.bad ? "text-signal-red" : "text-signal-green")}>{msg.text}</div>}
    </div>
  );
}

export default function AdminPanel() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Administration</h1>
        <p className="mt-1 text-sm text-slate-400">Manage who can use the system and review everything that was done.</p>
      </div>
      <Users />
      <AlertsCard />
      <AuditLog />
    </div>
  );
}
