import crypto from "crypto";
import Challan from "../models/Challan.js";
import { fineFor } from "./fines.js";

// Idempotent: one challan per violation.
export async function ensureChallan(violation, createdBy = "system") {
  const existing = await Challan.findOne({ violation: violation._id });
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt++) {
    const d = new Date();
    const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    try {
      return await Challan.create({
        challanNo: `CH-${day}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        violation: violation._id,
        violationCode: violation.violationCode,
        type: violation.type,
        plateNumber: violation.vehicle?.plateNumber || null,
        vehicleType: violation.vehicle?.vehicleType || null,
        cameraLabel: violation.cameraLabel || violation.camera?.name || null,
        amount: fineFor(violation.type),
        createdBy,
      });
    } catch (err) {
      if (err.code !== 11000) throw err; // retry only on challanNo collision
      const again = await Challan.findOne({ violation: violation._id });
      if (again) return again;
    }
  }
  throw new Error("Could not generate a unique challan number");
}
