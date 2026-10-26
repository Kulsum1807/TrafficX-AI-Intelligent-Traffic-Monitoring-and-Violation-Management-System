import { Router } from "express";
import Violation from "../models/Violation.js";
import { verifyChain } from "../utils/integrity.js";
import { auth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";

const router = Router();
const DEMO_ENABLED = process.env.DEMO_MODE !== "false";

// GET /api/integrity/status - cheap summary (no re-hashing)
router.get("/status", ...auth(), async (req, res) => {
  const [total, head, tampered] = await Promise.all([
    Violation.countDocuments({ "integrity.seq": { $exists: true } }),
    Violation.findOne({ "integrity.seq": { $exists: true } })
      .sort({ "integrity.seq": -1 })
      .select("integrity violationCode")
      .lean(),
    Violation.collection.countDocuments({ "integrity.tamperBackup": { $exists: true } }),
  ]);
  res.json({
    total,
    headSeq: head?.integrity.seq ?? 0,
    headHash: head?.integrity.hash ?? null,
    demoEnabled: DEMO_ENABLED,
    demoTamperedCount: tampered,
  });
});

// GET /api/integrity/verify - re-hash the entire chain
router.get("/verify", ...auth(), async (req, res) => {
  const started = Date.now();
  const result = await verifyChain();
  audit(req, "integrity_verified", {}, { ok: result.ok, total: result.total, broken: result.broken?.violationCode || null });
  res.json({ ...result, tookMs: Date.now() - started });
});

// ---- Viva demo helpers -------------------------------------------------
// Simulates someone editing the database directly (bypassing the API) so you
// can show the chain catching it. Disable with DEMO_MODE=false.

// POST /api/integrity/demo/tamper
router.post("/demo/tamper", ...auth("admin"), async (req, res) => {
  if (!DEMO_ENABLED) return res.status(403).json({ error: "Demo mode disabled" });
  const target = await Violation.collection.findOne(
    { "integrity.seq": { $exists: true }, "integrity.tamperBackup": { $exists: false } },
    { sort: { "integrity.seq": -1 }, skip: 3 }
  );
  if (!target) return res.status(404).json({ error: "No record available to tamper with" });
  const original = target.vehicle?.plateNumber ?? null;
  await Violation.collection.updateOne(
    { _id: target._id },
    { $set: { "vehicle.plateNumber": "GJ00XX0000", "integrity.tamperBackup": { plate: original } } }
  );
  audit(req, "demo_tamper", { type: "violation", id: target._id }, { code: target.violationCode });
  res.json({ tampered: target.violationCode, seq: target.integrity.seq, field: "vehicle.plateNumber" });
});

// POST /api/integrity/demo/restore
router.post("/demo/restore", ...auth("admin"), async (req, res) => {
  if (!DEMO_ENABLED) return res.status(403).json({ error: "Demo mode disabled" });
  const docs = await Violation.collection.find({ "integrity.tamperBackup": { $exists: true } }).toArray();
  for (const d of docs) {
    await Violation.collection.updateOne(
      { _id: d._id },
      { $set: { "vehicle.plateNumber": d.integrity.tamperBackup.plate }, $unset: { "integrity.tamperBackup": "" } }
    );
  }
  audit(req, "demo_restore", {}, { restored: docs.length });
  res.json({ restored: docs.length });
});

export default router;
