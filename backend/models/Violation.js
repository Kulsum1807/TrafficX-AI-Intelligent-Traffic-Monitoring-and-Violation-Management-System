import mongoose from "mongoose";

export const VIOLATION_TYPES = [
  "red_light",
  "no_helmet",
  "triple_riding",
  "wrong_side",
  "stop_line",
  "distracted_driving",
  "no_plate",
  "overspeeding",
];

export const SEVERITY_BY_TYPE = {
  red_light: "critical",
  wrong_side: "critical",
  triple_riding: "high",
  overspeeding: "high",
  distracted_driving: "high",
  no_helmet: "medium",
  stop_line: "medium",
  no_plate: "low",
};

const violationSchema = new mongoose.Schema(
  {
    violationCode: { type: String, required: true, unique: true }, // e.g. GJ-01-CD-5678
    type: { type: String, enum: VIOLATION_TYPES, required: true },
    severity: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      required: true,
    },
    status: {
      type: String,
      enum: ["pending_review", "verified", "rejected"],
      default: "pending_review",
    },
    camera: { type: mongoose.Schema.Types.ObjectId, ref: "Camera", required: true },
    cameraLabel: String, // denormalized for fast dashboard reads
    vehicle: {
      trackId: Number, // tracker ID from the CV pipeline (DeepSORT/ByteTrack)
      vehicleType: {
        type: String,
        enum: ["car", "motorcycle", "bus", "truck", "auto", "unknown"],
        default: "unknown",
      },
      plateNumber: { type: String, default: null },
      plateConfidence: { type: Number, default: null },
    },
    confidence: { type: Number, required: true }, // model confidence 0-1
    evidence: {
      imageUrl: { type: String, default: null },
      clipUrl: { type: String, default: null }, // pre/post buffer clip
      imageHash: { type: String, default: null }, // SHA-256 of the evidence image file
      clipHash: { type: String, default: null }, // SHA-256 of the evidence clip file
    },
    // Explainable AI: why the system flagged this (see utils/explain.js)
    explanation: {
      summary: { type: String, default: null },
      steps: [
        {
          _id: false,
          t: Number, // seconds relative to the first event
          label: String,
          detail: String,
        },
      ],
    },
    // Tamper-evident evidence chain (see utils/integrity.js)
    integrity: {
      seq: { type: Number },
      prevHash: { type: String },
      hash: { type: String },
    },
    reviewedBy: { type: String, default: null },
    reviewNotes: { type: String, default: null },
    occurredAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

violationSchema.index({ occurredAt: -1 });
violationSchema.index({ type: 1 });
violationSchema.index({ status: 1 });
violationSchema.index({ "integrity.seq": 1 }, { unique: true, sparse: true });
violationSchema.index({ "vehicle.plateNumber": 1 });

export default mongoose.model("Violation", violationSchema);
