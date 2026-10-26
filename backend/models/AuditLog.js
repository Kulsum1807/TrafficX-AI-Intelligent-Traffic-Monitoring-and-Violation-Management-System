import mongoose from "mongoose";

// Append-only record of who did what. Never updated or deleted by the API.
const auditSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, default: null },
  username: { type: String, default: "anonymous" },
  role: { type: String, default: null },
  action: { type: String, required: true, index: true },
  targetType: { type: String, default: null },
  targetId: { type: String, default: null },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  ip: { type: String, default: null },
});

export default mongoose.model("AuditLog", auditSchema);
