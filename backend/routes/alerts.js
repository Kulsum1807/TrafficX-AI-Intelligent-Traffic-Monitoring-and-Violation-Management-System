import { Router } from "express";
import { auth } from "../middleware/auth.js";
import { notifier } from "../utils/notify.js";
import { audit } from "../utils/audit.js";

const router = Router();

// GET /api/alerts/status (admin): which channels are configured
router.get("/status", ...auth("admin"), (req, res) => res.json(notifier.status()));

// POST /api/alerts/test (admin): send a test message to the configured recipients
router.post("/test", ...auth("admin"), async (req, res) => {
  const s = notifier.status();
  if (!s.email && !s.sms) return res.status(400).json({ error: "No alert channel is configured in backend/.env" });
  const result = await notifier.send({ subject: "[TrafficX] Test alert", text: "This is a test alert from TrafficX AI." });
  audit(req, "alert_test", {}, result);
  res.json(result);
});

export default router;
