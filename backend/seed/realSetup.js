// Switches the database to "real data only":
//   - deletes ALL violations and vehicle records (including the fake seeded ones)
//   - keeps your cameras (creates 6 default ones if there are none) with counters at zero
// After this, every number on the dashboard comes from live detection.
// Run:  npm run setup:real

import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import Camera from "../models/Camera.js";
import Violation from "../models/Violation.js";
import Vehicle from "../models/Vehicle.js";

const DEFAULT_CAMERAS = [
  { cameraId: "CAM-001", name: "SG Highway Junction", location: { lat: 23.0396, lng: 72.5066 } },
  { cameraId: "CAM-002", name: "CG Road Signal", location: { lat: 23.0258, lng: 72.5624 } },
  { cameraId: "CAM-003", name: "Ashram Road", location: { lat: 23.0225, lng: 72.5714 } },
  { cameraId: "CAM-004", name: "SPBR Satellite", location: { lat: 23.03, lng: 72.51 } },
  { cameraId: "CAM-005", name: "Iscon Cross Road", location: { lat: 23.028, lng: 72.507 } },
  { cameraId: "CAM-006", name: "Vastrapur Lake Junction", location: { lat: 23.0369, lng: 72.5297 } },
];

async function run() {
  await connectDB(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/smart_traffic");

  const [v, veh] = await Promise.all([Violation.deleteMany({}), Vehicle.deleteMany({})]);
  console.log(`[setup:real] removed ${v.deletedCount} violations, ${veh.deletedCount} vehicle records`);

  const count = await Camera.countDocuments();
  if (count === 0) {
    await Camera.insertMany(DEFAULT_CAMERAS.map((c) => ({ ...c, status: "online" })));
    console.log(`[setup:real] created ${DEFAULT_CAMERAS.length} default cameras`);
  } else {
    await Camera.updateMany({}, { vehicleCountToday: 0, violationCountToday: 0, congestionLevel: "low" });
    console.log(`[setup:real] kept ${count} cameras, counters reset to zero`);
  }

  await mongoose.disconnect();
  console.log("[setup:real] done. Restart the backend; all data from now on is live.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
