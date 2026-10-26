import mongoose from "mongoose";

// A DRAFT e-challan created from a verified violation. Nothing here is a legal
// document or a payment: it only becomes "issued" when an officer approves it.
const challanSchema = new mongoose.Schema(
  {
    challanNo: { type: String, required: true, unique: true },
    violation: { type: mongoose.Schema.Types.ObjectId, ref: "Violation", required: true, unique: true },
    violationCode: String,
    type: String,
    plateNumber: { type: String, default: null },
    vehicleType: { type: String, default: null },
    cameraLabel: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    status: { type: String, enum: ["draft", "issued", "cancelled"], default: "draft" },
    createdBy: String,
    issuedBy: { type: String, default: null },
    issuedAt: { type: Date, default: null },
    notes: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("Challan", challanSchema);
