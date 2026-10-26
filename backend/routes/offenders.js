import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import Violation from "../models/Violation.js";
import { scoreHistory } from "../utils/risk.js";

const router = Router();
router.use(requireAuth);

// GET /api/offenders?limit=10 - vehicles ranked by repeat-offender risk
router.get("/", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 10, 50);

  const groups = await Violation.aggregate([
    { $match: { "vehicle.plateNumber": { $ne: null }, status: { $ne: "rejected" } } },
    {
      $group: {
        _id: "$vehicle.plateNumber",
        vehicleType: { $last: "$vehicle.vehicleType" },
        lastSeen: { $max: "$occurredAt" },
        types: { $addToSet: "$type" },
        items: { $push: { severity: "$severity", occurredAt: "$occurredAt" } },
      },
    },
  ]);

  const ranked = groups
    .map((g) => ({
      plate: g._id,
      vehicleType: g.vehicleType,
      count: g.items.length,
      lastSeen: g.lastSeen,
      types: g.types.slice(0, 4),
      ...scoreHistory(g.items),
    }))
    .filter((o) => o.count >= 2)
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, limit);

  res.json(ranked);
});

export default router;
