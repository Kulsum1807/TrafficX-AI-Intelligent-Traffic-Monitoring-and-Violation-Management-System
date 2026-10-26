import mongoose from "mongoose";

const cameraSchema = new mongoose.Schema(
  {
    cameraId: { type: String, required: true, unique: true }, // e.g. "CAM-001"
    name: { type: String, required: true }, // e.g. "SG Highway Junction"
    location: {
      city: { type: String, default: "Ahmedabad" },
      lat: Number,
      lng: Number,
    },
    status: {
      type: String,
      enum: ["online", "offline", "maintenance"],
      default: "online",
    },
    streamUrl: { type: String, default: null }, // RTSP/HTTP feed, null while using demo footage
    thumbnailUrl: { type: String, default: null },
    congestionLevel: {
      type: String,
      enum: ["low", "medium", "high", "severe"],
      default: "low",
    },
    vehicleCountToday: { type: Number, default: 0 },
    violationCountToday: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model("Camera", cameraSchema);
