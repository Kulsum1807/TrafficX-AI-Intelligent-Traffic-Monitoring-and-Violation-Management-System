import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import Camera from "../models/Camera.js";
import Violation, { VIOLATION_TYPES, SEVERITY_BY_TYPE } from "../models/Violation.js";
import { computeHash, GENESIS } from "../utils/integrity.js";
import { generateExplanation } from "../utils/explain.js";
import { pickPlate } from "../utils/plates.js";

const CAMERAS = [
  { cameraId: "CAM-001", name: "SG Highway Junction", location: { lat: 23.0396, lng: 72.5066 }, congestionLevel: "high" },
  { cameraId: "CAM-002", name: "CG Road Signal", location: { lat: 23.0258, lng: 72.5624 }, congestionLevel: "medium" },
  { cameraId: "CAM-003", name: "Ashram Road", location: { lat: 23.0225, lng: 72.5714 }, congestionLevel: "medium" },
  { cameraId: "CAM-004", name: "SPBR Satellite", location: { lat: 23.0300, lng: 72.5100 }, congestionLevel: "high" },
  { cameraId: "CAM-005", name: "Iscon Cross Road", location: { lat: 23.0280, lng: 72.5070 }, congestionLevel: "severe" },
  { cameraId: "CAM-006", name: "Vastrapur Lake Junction", location: { lat: 23.0369, lng: 72.5297 }, congestionLevel: "low" },
];

const VEHICLE_TYPES = ["car", "motorcycle", "bus", "truck", "auto"];

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function genViolationCode() {
  const rto = String(Math.ceil(Math.random() * 5)).padStart(2, "0");
  const letters = Array.from({ length: 2 }, () =>
    String.fromCharCode(65 + Math.floor(Math.random() * 26))
  ).join("");
  const num = Math.floor(1000 + Math.random() * 9000);
  return `GJ-${rto}-${letters}-${num}`;
}

async function seed() {
  await connectDB(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/smart_traffic");

  await Promise.all([Camera.deleteMany({}), Violation.deleteMany({})]);

  const cameras = await Camera.insertMany(
    CAMERAS.map((c) => ({
      ...c,
      status: "online",
      vehicleCountToday: Math.floor(2000 + Math.random() * 6000),
      violationCountToday: 0,
    }))
  );

  // 14 days of history with rush-hour peaks (so the patrol forecast has a
  // real pattern to learn from), sealed into the tamper-evident chain.
  const HOUR_WEIGHTS = [1,1,1,1,1,2,4,8,10,8,5,4,5,5,4,5,7,10,10,8,5,3,2,1];
  const weightTotal = HOUR_WEIGHTS.reduce((a, b) => a + b, 0);
  function randomHour() {
    let r = Math.random() * weightTotal;
    for (let h = 0; h < 24; h++) {
      r -= HOUR_WEIGHTS[h];
      if (r <= 0) return h;
    }
    return 12;
  }

  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const TOTAL = 1500;
  const raw = [];
  for (let i = 0; i < TOTAL; i++) {
    const day = Math.floor(Math.random() * 14);
    const d = new Date(now - day * DAY);
    d.setHours(randomHour(), Math.floor(Math.random() * 60), Math.floor(Math.random() * 60), 0);
    if (d.getTime() > now) d.setTime(d.getTime() - DAY); // never in the future
    raw.push(d);
  }
  raw.sort((a, b) => a - b);

  const violations = [];
  let prevHash = GENESIS;
  raw.forEach((occurredAt, i) => {
    const type = randomFrom(VIOLATION_TYPES);
    const camera = randomFrom(cameras);
    const vehicleType = type === "no_helmet" || type === "triple_riding" ? "motorcycle" : randomFrom(VEHICLE_TYPES);
    const plateNumber = pickPlate(vehicleType);
    const trackId = Math.floor(Math.random() * 500);
    const confidence = Math.round((0.75 + Math.random() * 0.25) * 100) / 100;
    const isRecent = now - occurredAt.getTime() < DAY;

    const doc = {
      violationCode: genViolationCode(),
      type,
      severity: SEVERITY_BY_TYPE[type],
      // Only the last 24h is still awaiting review; older records are already decided.
      status: isRecent
        ? randomFrom(["pending_review", "pending_review", "verified", "rejected"])
        : randomFrom(["verified", "verified", "verified", "rejected"]),
      camera: camera._id,
      cameraLabel: camera.name,
      vehicle: {
        trackId,
        vehicleType,
        plateNumber,
        plateConfidence: plateNumber ? Math.round((0.7 + Math.random() * 0.3) * 100) / 100 : null,
      },
      confidence,
      evidence: { imageUrl: null, clipUrl: null },
      explanation: generateExplanation(type, { confidence, trackId, vehicleType, plateNumber }),
      occurredAt,
    };
    const seq = i + 1;
    const hash = computeHash(doc, prevHash, seq);
    doc.integrity = { seq, prevHash, hash };
    prevHash = hash;
    violations.push(doc);
  });
  await Violation.insertMany(violations, { ordered: true });

  // Sync each camera's violationCountToday with what we just inserted.
  for (const camera of cameras) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const count = violations.filter(
      (v) => String(v.camera) === String(camera._id) && v.occurredAt >= startOfDay
    ).length;
    await Camera.findByIdAndUpdate(camera._id, { violationCountToday: count });
  }

  console.log(`[seed] inserted ${cameras.length} cameras and ${violations.length} violations`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("[seed] failed:", err);
  process.exit(1);
});
