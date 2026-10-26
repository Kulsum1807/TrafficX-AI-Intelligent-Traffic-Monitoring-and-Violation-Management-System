// Repeat-offender risk score (0-100) from a vehicle's violation history.
// Each violation contributes severity points that decay with a 30-day time
// constant (recent behaviour matters more); a saturating curve maps the sum
// to 0-100 so one bad day can't exceed the scale. Rejected (false-positive)
// violations are excluded.

import Violation from "../models/Violation.js";

const SEVERITY_POINTS = { critical: 25, high: 15, medium: 8, low: 3 };
const TAU_DAYS = 30;
const SCALE = 60;

export function scoreHistory(items, now = Date.now()) {
  let raw = 0;
  for (const v of items) {
    const ageDays = Math.max(0, (now - new Date(v.occurredAt).getTime()) / 86400000);
    raw += (SEVERITY_POINTS[v.severity] || 5) * Math.exp(-ageDays / TAU_DAYS);
  }
  const score = Math.round(100 * (1 - Math.exp(-raw / SCALE)));
  return { score, level: levelFor(score) };
}

export function levelFor(score) {
  if (score >= 75) return "habitual";
  if (score >= 50) return "high";
  if (score >= 25) return "watch";
  return "low";
}

// One query for a whole page of violations.
export async function riskForPlates(plates) {
  const unique = [...new Set(plates.filter(Boolean))];
  const map = {};
  if (unique.length === 0) return map;
  const rows = await Violation.find({
    "vehicle.plateNumber": { $in: unique },
    status: { $ne: "rejected" },
  })
    .select("vehicle.plateNumber severity occurredAt")
    .lean();
  const grouped = {};
  for (const r of rows) (grouped[r.vehicle.plateNumber] ||= []).push(r);
  for (const [plate, items] of Object.entries(grouped)) {
    map[plate] = { ...scoreHistory(items), count: items.length };
  }
  return map;
}

// Attach { risk } to violation docs (plain objects returned).
export async function withRisk(docs) {
  const list = Array.isArray(docs) ? docs : [docs];
  const plain = list.map((d) => (typeof d.toObject === "function" ? d.toObject() : d));
  const risk = await riskForPlates(plain.map((d) => d.vehicle?.plateNumber));
  const out = plain.map((d) => ({ ...d, risk: risk[d.vehicle?.plateNumber] || null }));
  return Array.isArray(docs) ? out : out[0];
}
