import { Router } from "express";
import AuditLog from "../models/AuditLog.js";
import { auth } from "../middleware/auth.js";

const router = Router();

// GET /api/audit?limit=100&action=&username=   (admin only)
router.get("/", ...auth("admin"), async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const filter = {};
  if (req.query.action) filter.action = String(req.query.action);
  if (req.query.username) filter.username = String(req.query.username).toLowerCase();
  const items = await AuditLog.find(filter).sort({ at: -1 }).limit(limit).lean();
  res.json(items);
});

export default router;
