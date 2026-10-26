import AuditLog from "../models/AuditLog.js";

// Fire-and-forget: a failed audit write must never break the request.
export function audit(req, action, target = {}, details = {}) {
  AuditLog.create({
    userId: req.user?.id || null,
    username: req.user?.username || details.username || "anonymous",
    role: req.user?.role || null,
    action,
    targetType: target.type || null,
    targetId: target.id ? String(target.id) : null,
    details,
    ip: req.ip,
  }).catch((err) => console.error("[audit] write failed:", err.message));
}
