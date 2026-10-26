import { Router } from "express";
import PDFDocument from "pdfkit";
import Violation from "../models/Violation.js";
import Camera from "../models/Camera.js";
import { requireAuth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";
import { csvRow } from "../utils/csv.js";
import { scoreHistory } from "../utils/risk.js";
import { violationLabel } from "../utils/challanPdf.js";

const router = Router();
router.use(requireAuth);

const TZ = () => process.env.TIMEZONE || "Asia/Kolkata";

async function buildFilter(q) {
  const f = {};
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  if (from && !isNaN(from)) f.occurredAt = { $gte: from };
  if (to && !isNaN(to)) {
    to.setHours(23, 59, 59, 999); // "to" is inclusive of the whole day
    f.occurredAt = { ...(f.occurredAt || {}), $lte: to };
  }
  if (q.type) f.type = String(q.type);
  if (q.status) f.status = String(q.status);
  if (q.camera) {
    const cam = await Camera.findOne({ cameraId: String(q.camera) }).select("_id");
    f.camera = cam ? cam._id : null;
  }
  return f;
}

async function buildSummary(filter) {
  const [total, byType, byStatus, bySeverity, byCamera, byDay, offenders] = await Promise.all([
    Violation.countDocuments(filter),
    Violation.aggregate([{ $match: filter }, { $group: { _id: "$type", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Violation.aggregate([{ $match: filter }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Violation.aggregate([{ $match: filter }, { $group: { _id: "$severity", count: { $sum: 1 } } }]),
    Violation.aggregate([
      { $match: filter },
      { $group: { _id: "$cameraLabel", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Violation.aggregate([
      { $match: filter },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$occurredAt", timezone: TZ() } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Violation.aggregate([
      { $match: { ...filter, "vehicle.plateNumber": { $ne: null }, status: { $ne: "rejected" } } },
      { $group: { _id: "$vehicle.plateNumber", items: { $push: { severity: "$severity", occurredAt: "$occurredAt" } } } },
    ]),
  ]);
  const map = (rows, k = "_id") => rows.map((r) => ({ key: r[k], count: r.count }));
  const topOffenders = offenders
    .map((o) => ({ plate: o._id, count: o.items.length, ...scoreHistory(o.items) }))
    .filter((o) => o.count >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  return { total, byType: map(byType), byStatus: map(byStatus), bySeverity: map(bySeverity), byCamera: map(byCamera), byDay: map(byDay), topOffenders };
}

// GET /api/reports/summary?from=&to=&camera=&type=&status=
router.get("/summary", async (req, res) => {
  res.json(await buildSummary(await buildFilter(req.query)));
});

// GET /api/reports/violations.csv  (download; supports ?token= for plain links)
router.get("/violations.csv", async (req, res) => {
  const filter = await buildFilter(req.query);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="violations-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.write("\ufeff"); // BOM so Excel reads UTF-8
  res.write(csvRow(["violation_id", "time", "type", "severity", "status", "camera", "plate", "vehicle_type", "confidence", "reviewed_by", "evidence_image", "seal_hash"]));
  const cursor = Violation.find(filter).sort({ occurredAt: -1 }).lean().cursor();
  for await (const v of cursor) {
    res.write(csvRow([v.violationCode, v.occurredAt, v.type, v.severity, v.status, v.cameraLabel, v.vehicle?.plateNumber, v.vehicle?.vehicleType, v.confidence, v.reviewedBy, v.evidence?.imageUrl, v.integrity?.hash]));
  }
  audit(req, "report_exported", {}, { format: "csv", ...req.query, token: undefined });
  res.end();
});

// GET /api/reports/summary.pdf
router.get("/summary.pdf", async (req, res) => {
  const s = await buildSummary(await buildFilter(req.query));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="traffic-report-${new Date().toISOString().slice(0, 10)}.pdf"`);
  const doc = new PDFDocument({ size: "A4", margin: 50 });
  doc.pipe(res);
  doc.font("Helvetica-Bold").fontSize(20).text("TrafficX AI - Violation report");
  doc.font("Helvetica").fontSize(10).fillColor("#666")
    .text(`Period: ${req.query.from || "start"} to ${req.query.to || "now"}   Generated: ${new Date().toLocaleString("en-IN")}`);
  doc.moveDown().fillColor("#111").font("Helvetica-Bold").fontSize(14).text(`Total violations: ${s.total}`);
  const table = (title, rows, label = (k) => k) => {
    doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).fillColor("#111").text(title);
    doc.font("Helvetica").fontSize(10).fillColor("#333");
    if (!rows.length) doc.text("No data");
    rows.slice(0, 15).forEach((r) => doc.text(`${String(label(r.key)).padEnd(34)} ${r.count}`));
  };
  table("By violation type", s.byType, violationLabel);
  table("By camera", s.byCamera);
  table("By review status", s.byStatus);
  table("By severity", s.bySeverity);
  table("Per day", s.byDay);
  doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).text("Top repeat offenders (risk score)");
  doc.font("Helvetica").fontSize(10);
  if (!s.topOffenders.length) doc.text("None");
  s.topOffenders.forEach((o) => doc.text(`${o.plate.padEnd(16)} ${String(o.count).padStart(3)} violations   risk ${o.score} (${o.level})`));
  doc.moveDown(1.5).font("Helvetica-Oblique").fontSize(8).fillColor("#888")
    .text("AI-assisted detections; unverified items are included unless filtered by status.");
  doc.end();
  audit(req, "report_exported", {}, { format: "pdf" });
});

// GET /api/reports/heatmap-time?days=14&camera=  weekday x hour grid
router.get("/heatmap-time", async (req, res) => {
  const days = Math.min(Number(req.query.days) || 14, 90);
  const filter = await buildFilter({ camera: req.query.camera });
  filter.occurredAt = { $gte: new Date(Date.now() - days * 86400000) };
  filter.status = { $ne: "rejected" };
  const rows = await Violation.aggregate([
    { $match: filter },
    {
      $group: {
        _id: { dow: { $dayOfWeek: { date: "$occurredAt", timezone: TZ() } }, hour: { $hour: { date: "$occurredAt", timezone: TZ() } } },
        count: { $sum: 1 },
      },
    },
  ]);
  const cells = Array.from({ length: 7 }, () => Array(24).fill(0)); // index 0 = Sunday
  let max = 0;
  for (const r of rows) {
    cells[r._id.dow - 1][r._id.hour] = r.count;
    max = Math.max(max, r.count);
  }
  res.json({ days, max, cells });
});

export default router;
