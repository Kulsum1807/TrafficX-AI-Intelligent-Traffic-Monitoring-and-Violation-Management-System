import { Router } from "express";
import Camera from "../models/Camera.js";
import { auth, ingestAuth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";

const router = Router();

// GET /api/cameras - list all cameras
router.get("/", ...auth(), async (req, res) => {
  const cameras = await Camera.find().sort({ cameraId: 1 });
  res.json(cameras);
});

// POST /api/cameras/telemetry/:cameraId
// Sent by the live detector every ~10s: how many vehicles are in view and how
// many new ones were tracked. Drives the real vehicle counts and congestion level.
router.post("/telemetry/:cameraId", ingestAuth, async (req, res) => {
  const inFrame = Math.max(0, Number(req.body.vehiclesInFrame) || 0);
  const added = Math.max(0, Math.min(500, Number(req.body.newVehicles) || 0));
  const congestionLevel = inFrame <= 2 ? "low" : inFrame <= 5 ? "medium" : inFrame <= 9 ? "high" : "severe";
  const camera = await Camera.findOneAndUpdate(
    { cameraId: req.params.cameraId },
    { $inc: { vehicleCountToday: added }, congestionLevel },
    { new: true }
  );
  if (!camera) return res.status(404).json({ error: "Camera not found" });
  const payload = { cameraId: camera.cameraId, name: camera.name, congestionLevel, vehiclesInFrame: inFrame, newVehicles: added, vehicleCountToday: camera.vehicleCountToday, at: Date.now() };
  req.app.get("io")?.emit("camera:telemetry", payload); // live analytics on every dashboard
  res.json(payload);
});

// GET /api/cameras/:id
router.get("/:id", ...auth(), async (req, res) => {
  const camera = await Camera.findById(req.params.id);
  if (!camera) return res.status(404).json({ error: "Camera not found" });
  res.json(camera);
});

// POST /api/cameras - register a new camera (admin)
router.post("/", ...auth("admin"), async (req, res) => {
  try {
    const camera = await Camera.create(req.body);
    audit(req, "camera_created", { type: "camera", id: camera._id }, { cameraId: camera.cameraId });
    res.status(201).json(camera);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/cameras/:id (admin)
router.patch("/:id", ...auth("admin"), async (req, res) => {
  try {
    const camera = await Camera.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!camera) return res.status(404).json({ error: "Camera not found" });
    audit(req, "camera_updated", { type: "camera", id: camera._id }, { cameraId: camera.cameraId, fields: Object.keys(req.body) });
    res.json(camera);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/cameras/:id (admin)
router.delete("/:id", ...auth("admin"), async (req, res) => {
  const camera = await Camera.findByIdAndDelete(req.params.id);
  if (!camera) return res.status(404).json({ error: "Camera not found" });
  audit(req, "camera_deleted", { type: "camera", id: camera._id }, { cameraId: camera.cameraId });
  res.json({ deleted: true });
});

export default router;
