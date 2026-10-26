import { Router } from "express";
import Challan from "../models/Challan.js";
import Violation from "../models/Violation.js";
import { auth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";
import { ensureChallan } from "../utils/challan.js";
import { renderChallanPdf } from "../utils/challanPdf.js";
import { notifier } from "../utils/notify.js";

const router = Router();

// GET /api/challans?status=&limit=
router.get("/", ...auth(), async (req, res) => {
  const filter = req.query.status ? { status: String(req.query.status) } : {};
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  res.json(await Challan.find(filter).sort({ createdAt: -1 }).limit(limit).lean());
});

// POST /api/challans/from-violation/:violationId  (violation must be verified)
router.post("/from-violation/:violationId", ...auth("officer", "admin"), async (req, res) => {
  const v = await Violation.findById(req.params.violationId);
  if (!v) return res.status(404).json({ error: "Violation not found" });
  if (v.status !== "verified") return res.status(400).json({ error: "Only verified violations can have a challan" });
  const challan = await ensureChallan(v, req.user.username);
  audit(req, "challan_drafted", { type: "challan", id: challan._id }, { challanNo: challan.challanNo });
  res.status(201).json(challan);
});

// PATCH /api/challans/:id/issue  (officer approves; sends the control-room alert)
router.patch("/:id/issue", ...auth("officer", "admin"), async (req, res) => {
  const challan = await Challan.findById(req.params.id);
  if (!challan) return res.status(404).json({ error: "Challan not found" });
  if (challan.status !== "draft") return res.status(400).json({ error: `Challan is already ${challan.status}` });
  challan.status = "issued";
  challan.issuedBy = req.user.name || req.user.username;
  challan.issuedAt = new Date();
  if (req.body?.notes) challan.notes = String(req.body.notes).slice(0, 500);
  await challan.save();
  audit(req, "challan_issued", { type: "challan", id: challan._id }, { challanNo: challan.challanNo, amount: challan.amount });
  notifier.notifyChallanIssued(challan).catch(() => {});
  res.json(challan);
});

// PATCH /api/challans/:id/cancel  (admin)
router.patch("/:id/cancel", ...auth("admin"), async (req, res) => {
  const challan = await Challan.findByIdAndUpdate(req.params.id, { status: "cancelled" }, { new: true });
  if (!challan) return res.status(404).json({ error: "Challan not found" });
  audit(req, "challan_cancelled", { type: "challan", id: challan._id }, { challanNo: challan.challanNo });
  res.json(challan);
});

// GET /api/challans/:id/pdf
router.get("/:id/pdf", ...auth(), async (req, res) => {
  const challan = await Challan.findById(req.params.id).lean();
  if (!challan) return res.status(404).json({ error: "Challan not found" });
  const violation = await Violation.findById(challan.violation).populate("camera", "cameraId name").lean();
  const pdf = await renderChallanPdf(challan, violation, violation?.camera || {});
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${challan.challanNo}.pdf"`);
  res.send(pdf);
});

export default router;
