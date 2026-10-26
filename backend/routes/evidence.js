import express, { Router } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { ingestAuth } from "../middleware/auth.js";

const router = Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const EVIDENCE_DIR = path.join(__dirname, "..", "evidence");
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

// POST /api/evidence
// Body: { cameraId, image }  where image is a JPEG data URL (data:image/jpeg;base64,...)
// Stores the frame on disk and returns its URL plus SHA-256, which the caller
// puts in the violation's evidence so the file itself becomes tamper-evident.
router.post("/", ingestAuth, (req, res) => {
  const { cameraId = "cam", image } = req.body || {};
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(image || "");
  if (!match) return res.status(400).json({ error: "image must be a JPEG data URL" });

  const buffer = Buffer.from(match[1], "base64");
  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
    return res.status(400).json({ error: "image empty or larger than 3 MB" });
  }

  const safeCam = String(cameraId).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) || "cam";
  const filename = `${safeCam}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}.jpg`;
  fs.writeFileSync(path.join(EVIDENCE_DIR, filename), buffer);

  res.status(201).json({
    imageUrl: `/evidence/${filename}`,
    imageHash: crypto.createHash("sha256").update(buffer).digest("hex"),
  });
});

// POST /api/evidence/clip?cameraId=CAM-001
// Body: raw video/webm bytes (the 10s pre/post-event clip recorded by the detector).
router.post("/clip", ingestAuth, express.raw({ type: "video/webm", limit: "40mb" }), (req, res) => {
  const buffer = req.body;
  if (!Buffer.isBuffer(buffer) || buffer.length < 1000) {
    return res.status(400).json({ error: "Send the clip as a video/webm body" });
  }
  const safeCam = String(req.query.cameraId || "cam").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) || "cam";
  const filename = `${safeCam}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}.webm`;
  fs.writeFileSync(path.join(EVIDENCE_DIR, filename), buffer);
  res.status(201).json({
    clipUrl: `/evidence/${filename}`,
    clipHash: crypto.createHash("sha256").update(buffer).digest("hex"),
  });
});

export default router;
