import { Router } from "express";
import Violation, { SEVERITY_BY_TYPE } from "../models/Violation.js";
import Camera from "../models/Camera.js";
import { createSealedViolation, verifyOne } from "../utils/integrity.js";
import { generateExplanation } from "../utils/explain.js";
import { withRisk } from "../utils/risk.js";
import { auth, ingestAuth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";
import { ensureChallan } from "../utils/challan.js";
import { notifier } from "../utils/notify.js";

const router = Router();

function genViolationCode() {
  const state = "GJ";
  const rto = String(Math.ceil(Math.random() * 5)).padStart(2, "0");
  const letters = Array.from({ length: 2 }, () =>
    String.fromCharCode(65 + Math.floor(Math.random() * 26))
  ).join("");
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${state}-${rto}-${letters}-${num}`;
}

// GET /api/violations?type=&severity=&status=&camera=&limit=&page=
// Each item also carries `risk` (repeat-offender score for its plate).
router.get("/", ...auth(), async (req, res) => {
  const { type, severity, status, camera, limit = 25, page = 1 } = req.query;
  const filter = {};
  if (type) filter.type = type;
  if (severity) filter.severity = severity;
  if (status) filter.status = status;
  if (camera) filter.camera = camera;

  const skip = (Number(page) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    Violation.find(filter)
      .sort({ occurredAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .populate("camera", "cameraId name location"),
    Violation.countDocuments(filter),
  ]);

  res.json({ items: await withRisk(items), total, page: Number(page), limit: Number(limit) });
});

// GET /api/violations/:id/verify - is this record's evidence seal intact?
router.get("/:id/verify", ...auth(), async (req, res) => {
  const result = await verifyOne(req.params.id);
  if (!result) return res.status(404).json({ error: "Violation not found" });
  res.json(result);
});

// GET /api/violations/:id
router.get("/:id", ...auth(), async (req, res) => {
  const violation = await Violation.findById(req.params.id).populate("camera");
  if (!violation) return res.status(404).json({ error: "Violation not found" });
  res.json(await withRisk(violation));
});

// POST /api/violations
// Contract endpoint for the Python CV/detection service. Body shape:
// {
//   type: "red_light" | "no_helmet" | ... ,
//   cameraId: "CAM-001",           // Camera.cameraId, not the Mongo _id
//   confidence: 0.94,
//   vehicle: { trackId, vehicleType, plateNumber?, plateConfidence? },
//   evidence: { imageUrl?, clipUrl? },
//   explanation?: { summary, steps: [{ t, label, detail }] },  // optional
//   occurredAt?: ISODate
// }
// If `explanation` is omitted one is generated. The record is sealed into the
// tamper-evident hash chain on creation.
router.post("/", ingestAuth, async (req, res) => {
  try {
    const { type, cameraId, confidence, vehicle = {}, evidence = {}, explanation, occurredAt } = req.body;

    if (!type || !cameraId || confidence === undefined) {
      return res.status(400).json({ error: "type, cameraId and confidence are required" });
    }

    const camera = await Camera.findOne({ cameraId });
    if (!camera) return res.status(404).json({ error: `Unknown cameraId ${cameraId}` });

    const violation = await createSealedViolation({
      violationCode: genViolationCode(),
      type,
      severity: SEVERITY_BY_TYPE[type] || "medium",
      camera: camera._id,
      cameraLabel: camera.name,
      vehicle,
      confidence,
      evidence,
      explanation:
        explanation?.summary
          ? explanation
          : generateExplanation(type, {
              confidence,
              trackId: vehicle.trackId,
              vehicleType: vehicle.vehicleType,
              plateNumber: vehicle.plateNumber,
            }),
      occurredAt: occurredAt ? new Date(occurredAt) : new Date(),
    });

    await Camera.findByIdAndUpdate(camera._id, {
      $inc: { violationCountToday: 1 },
    });

    audit(req, "violation_created", { type: "violation", id: violation._id }, {
      code: violation.violationCode,
      violationType: type,
      cameraId,
      source: req.user.role === "service" ? "cv-service" : "browser-ai",
    });
    const populated = await violation.populate("camera", "cameraId name location");
    const decorated = await withRisk(populated);

    req.app.get("io")?.emit("violation:new", decorated);
    notifier.notifyViolation(decorated).catch((e) => console.error("[alerts]", e.message));

    res.status(201).json(decorated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/violations/:id/review - human verification step
// Body: { status: "verified" | "rejected", reviewedBy, reviewNotes? }
router.patch("/:id/review", ...auth("officer", "admin"), async (req, res) => {
  const { status, reviewNotes } = req.body;
  const reviewedBy = req.user.name || req.user.username;
  if (!["verified", "rejected"].includes(status)) {
    return res.status(400).json({ error: "status must be 'verified' or 'rejected'" });
  }
  const violation = await Violation.findByIdAndUpdate(
    req.params.id,
    { status, reviewedBy, reviewNotes },
    { new: true }
  ).populate("camera", "cameraId name location");

  if (!violation) return res.status(404).json({ error: "Violation not found" });

  audit(req, status === "verified" ? "violation_verified" : "violation_dismissed", { type: "violation", id: violation._id }, {
    code: violation.violationCode,
    violationType: violation.type,
  });
  // A verified violation automatically gets a DRAFT challan; an officer still has to issue it.
  if (status === "verified") {
    try {
      const challan = await ensureChallan(violation, req.user.username);
      audit(req, "challan_drafted", { type: "challan", id: challan._id }, { challanNo: challan.challanNo });
    } catch (err) {
      console.error("[challan] draft failed:", err.message);
    }
  }
  const decorated = await withRisk(violation);
  req.app.get("io")?.emit("violation:updated", decorated);
  res.json(decorated);
});

export default router;
