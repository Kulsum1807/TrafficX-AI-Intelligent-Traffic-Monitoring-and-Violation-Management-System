import mongoose from "mongoose";

// One row per detected vehicle track, used for counts/analytics independent
// of whether that vehicle committed a violation.
const vehicleSchema = new mongoose.Schema(
  {
    trackId: { type: Number, required: true },
    camera: { type: mongoose.Schema.Types.ObjectId, ref: "Camera", required: true },
    vehicleType: {
      type: String,
      enum: ["car", "motorcycle", "bus", "truck", "auto", "unknown"],
      default: "unknown",
    },
    plateNumber: { type: String, default: null },
    firstSeenAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.model("Vehicle", vehicleSchema);
