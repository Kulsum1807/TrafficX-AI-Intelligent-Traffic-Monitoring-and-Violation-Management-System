// Demo detection simulator.
// Each camera is assigned a specific violation type so that
// the dashboard alerts stay consistent with the camera feeds.

import Camera from "../models/Camera.js";
import { SEVERITY_BY_TYPE } from "../models/Violation.js";
import { createSealedViolation } from "../utils/integrity.js";
import { generateExplanation } from "../utils/explain.js";
import { withRisk } from "../utils/risk.js";
import { pickPlate } from "../utils/plates.js";

const VEHICLE_TYPES = ["car", "motorcycle", "bus", "truck", "auto"];

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function genViolationCode() {
  const rto = String(Math.ceil(Math.random() * 5)).padStart(2, "0");

  const letters = Array.from({ length: 2 }, () =>
    String.fromCharCode(65 + Math.floor(Math.random() * 26)),
  ).join("");

  const num = Math.floor(1000 + Math.random() * 9000);

  return `GJ-${rto}-${letters}-${num}`;
}

/*
  Each camera gets its own demo violation type.

  CAM-001 → No Helmet
  CAM-002 → Wrong Side Driving
  CAM-003 → Stop-Line Violation
  CAM-004 → Overspeeding
  CAM-005 → Red Light Violation
  CAM-006 → Distracted Driving
*/

const CAMERA_ALERTS = {
  "CAM-001": {
    type: "no_helmet",
    vehicleType: "motorcycle",
  },

  "CAM-002": {
    type: "wrong_side",
    vehicleType: "auto",
  },

  "CAM-003": {
    type: "stop_line",
    vehicleType: "car",
  },

  "CAM-004": {
    type: "overspeeding",
    vehicleType: "car",
  },

  "CAM-005": {
    type: "red_light",
    vehicleType: "motorcycle",
  },

  "CAM-006": {
    type: "distracted_driving",
    vehicleType: "car",
  },
};

export function startDetectionSimulator(io, intervalMs = 4000) {
  console.log(
    `[simulator] running every ${intervalMs}ms (set SIMULATE=false to disable)`,
  );

  const tick = async () => {
    try {
      const cameras = await Camera.find({
        status: "online",
      });

      if (cameras.length === 0) return;

      // Pick an online camera
      const camera = randomFrom(cameras);

      // Get the violation assigned to this camera
      const alert = CAMERA_ALERTS[camera.cameraId];

      if (!alert) {
        console.log(
          `[simulator] No alert configuration for ${camera.cameraId}`,
        );
        return;
      }

      const type = alert.type;

      const trackId = Math.floor(Math.random() * 999);
      const plateNumber = pickPlate(alert.vehicleType);
      const confidence = Math.round((0.85 + Math.random() * 0.15) * 100) / 100;

      const violation = await createSealedViolation({
        violationCode: genViolationCode(),
        type,
        severity: SEVERITY_BY_TYPE[type],
        camera: camera._id,
        cameraLabel: camera.name,
        vehicle: {
          trackId,
          vehicleType: alert.vehicleType,
          plateNumber,
          plateConfidence: plateNumber ? Math.round((0.7 + Math.random() * 0.3) * 100) / 100 : null,
        },
        confidence,
        evidence: { imageUrl: null, clipUrl: null },
        explanation: generateExplanation(type, {
          confidence,
          trackId,
          vehicleType: alert.vehicleType,
          plateNumber,
        }),
        occurredAt: new Date(),
      });

      await Camera.findByIdAndUpdate(camera._id, {
        $inc: {
          violationCountToday: 1,
          vehicleCountToday: Math.floor(Math.random() * 5) + 1,
        },
      });

      const populated = await violation.populate(
        "camera",
        "cameraId name location",
      );

      io.emit("violation:new", await withRisk(populated));
    } catch (err) {
      console.error("[simulator] tick failed:", err.message);
    }
  };

  const handle = setInterval(tick, intervalMs);

  return () => clearInterval(handle);
}
