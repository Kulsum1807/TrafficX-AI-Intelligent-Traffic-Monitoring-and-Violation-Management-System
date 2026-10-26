import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import Camera from "../models/Camera.js";
import Violation from "../models/Violation.js";

const router = Router();
router.use(requireAuth);

// GET /api/dashboard/summary - the 4 top stat cards
router.get("/summary", async (req, res) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [activeViolations, cameras, vehicleCountAgg, avgConfidenceAgg] = await Promise.all([
    Violation.countDocuments({ status: "pending_review" }),
    Camera.find(),
    Camera.aggregate([{ $group: { _id: null, total: { $sum: "$vehicleCountToday" } } }]),
    Violation.aggregate([
      { $match: { occurredAt: { $gte: startOfDay } } },
      { $group: { _id: null, avg: { $avg: "$confidence" } } },
    ]),
  ]);

  const liveCameras = cameras.filter((c) => c.status === "online").length;
  const congestionScore = { low: 1, medium: 2, high: 3, severe: 4 };
  const avgCongestion =
    cameras.reduce((sum, c) => sum + (congestionScore[c.congestionLevel] || 1), 0) /
    (cameras.length || 1);
  const congestionLabel =
    avgCongestion >= 3.5 ? "Severe" : avgCongestion >= 2.5 ? "High" : avgCongestion >= 1.5 ? "Medium" : "Low";
  const criticalZones = cameras.filter((c) => c.congestionLevel === "high" || c.congestionLevel === "severe").length;

  res.json({
    activeViolations,
    liveCameras,
    totalCameras: cameras.length,
    congestionLevel: congestionLabel,
    criticalZones,
    detectionRate: avgConfidenceAgg[0] ? Math.round(avgConfidenceAgg[0].avg * 1000) / 10 : 0,
    vehiclesToday: vehicleCountAgg[0]?.total || 0,
  });
});

// GET /api/dashboard/violation-trends?hours=24 - violations per hour bucket
router.get("/violation-trends", async (req, res) => {
  const hours = Number(req.query.hours) || 24;
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);

  const trends = await Violation.aggregate([
    { $match: { occurredAt: { $gte: since } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%dT%H:00", date: "$occurredAt" } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.json(trends.map((t) => ({ hour: t._id, count: t.count })));
});

// GET /api/dashboard/violations-by-type
router.get("/violations-by-type", async (req, res) => {
  const breakdown = await Violation.aggregate([
    { $group: { _id: "$type", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  res.json(breakdown.map((b) => ({ type: b._id, count: b.count })));
});

// GET /api/dashboard/heatmap - violations grouped by camera/location
router.get("/heatmap", async (req, res) => {
  const heatmap = await Violation.aggregate([
    { $group: { _id: "$camera", count: { $sum: 1 } } },
    {
      $lookup: {
        from: "cameras",
        localField: "_id",
        foreignField: "_id",
        as: "camera",
      },
    },
    { $unwind: "$camera" },
    {
      $project: {
        _id: 0,
        cameraId: "$camera.cameraId",
        name: "$camera.name",
        count: 1,
      },
    },
    { $sort: { count: -1 } },
  ]);
  res.json(heatmap);
});


// GET /api/dashboard/patrol-forecast
// Predicts violation workload per camera for the next 6 hours from the
// hour-of-day pattern of the last 14 days (simple, explainable statistics:
// mean violations per hour). Levels are relative to the busiest slot.
router.get("/patrol-forecast", async (req, res) => {
  const tz = process.env.TIMEZONE || "Asia/Kolkata";
  const lookbackDays = 14;
  const since = new Date(Date.now() - lookbackDays * 86400000);

  const [rows, typeRows, cameras] = await Promise.all([
    Violation.aggregate([
      { $match: { occurredAt: { $gte: since }, status: { $ne: "rejected" } } },
      {
        $group: {
          _id: {
            camera: "$camera",
            day: { $dateToString: { format: "%Y-%m-%d", date: "$occurredAt", timezone: tz } },
            hour: { $hour: { date: "$occurredAt", timezone: tz } },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Violation.aggregate([
      { $match: { occurredAt: { $gte: since }, status: { $ne: "rejected" } } },
      { $group: { _id: { camera: "$camera", type: "$type" }, count: { $sum: 1 } } },
    ]),
    Camera.find().lean(),
  ]);

  const days = new Set(rows.map((r) => r._id.day));
  const daysObserved = Math.max(1, days.size);

  // totals[cameraId][hour] = violations across all observed days
  const totals = {};
  for (const r of rows) {
    const key = String(r._id.camera);
    (totals[key] ||= Array(24).fill(0))[r._id.hour] += r.count;
  }

  const topType = {};
  for (const r of typeRows) {
    const key = String(r._id.camera);
    if (!topType[key] || r.count > topType[key].count) topType[key] = { type: r._id.type, count: r.count };
  }

  const nowHour =
    Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date())) % 24;

  const fmt = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;

  let peak = 0.0001;
  for (const hrs of Object.values(totals)) for (const c of hrs) peak = Math.max(peak, c / daysObserved);

  const slots = [];
  for (let offset = 0; offset < 6; offset++) {
    const hour = (nowHour + offset) % 24;
    for (const cam of cameras) {
      const expected = (totals[String(cam._id)]?.[hour] || 0) / daysObserved;
      const ratio = expected / peak;
      const level = ratio >= 0.7 ? "severe" : ratio >= 0.45 ? "high" : ratio >= 0.2 ? "moderate" : "low";
      slots.push({
        cameraId: cam.cameraId,
        name: cam.name,
        hour,
        label: fmt(hour),
        isNow: offset === 0,
        expected: Math.round(expected * 10) / 10,
        level,
        officers: level === "severe" ? 3 : level === "high" ? 2 : level === "moderate" ? 1 : 0,
        topType: topType[String(cam._id)]?.type || null,
      });
    }
  }

  const recommendations = slots
    .filter((s) => s.officers > 0)
    .sort((a, b) => b.expected - a.expected)
    .slice(0, 6);

  res.json({ timezone: tz, daysObserved, windowHours: 6, recommendations });
});

export default router;
