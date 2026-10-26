import "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { computeHash, GENESIS } from "../utils/integrity.js";
import { generateExplanation } from "../utils/explain.js";
import { scoreHistory, levelFor } from "../utils/risk.js";
import { fineFor, DEFAULT_FINES } from "../utils/fines.js";
import { csvCell, csvRow } from "../utils/csv.js";
import { pickPlate } from "../utils/plates.js";

const record = () => ({
  violationCode: "GJ-01-AB-1234", type: "red_light", severity: "critical", camera: new mongoose.Types.ObjectId(),
  vehicle: { trackId: 7, vehicleType: "car", plateNumber: "GJ01AB1234", plateConfidence: 0.9 }, confidence: 0.93,
  evidence: { imageUrl: null, clipUrl: null }, explanation: generateExplanation("red_light", { confidence: 0.93, trackId: 7 }), occurredAt: new Date(),
});

test("integrity chain: hashes are stable and detect tampering", () => {
  const r = record();
  const h = computeHash(r, GENESIS, 1);
  assert.equal(h, computeHash(JSON.parse(JSON.stringify(r)), GENESIS, 1), "same hash after a JSON round trip");
  assert.notEqual(h, computeHash({ ...r, vehicle: { ...r.vehicle, plateNumber: "GJ00XX0000" } }, GENESIS, 1));
  assert.notEqual(h, computeHash(r, GENESIS, 2), "sequence number is part of the hash");
  assert.notEqual(h, computeHash(r, "f".repeat(64), 1), "previous hash is part of the hash");
  const withHash = { ...r, evidence: { ...r.evidence, imageHash: "a".repeat(64) } };
  assert.notEqual(h, computeHash(withHash, GENESIS, 1), "image hash is sealed");
});

test("explanations exist for every violation type", () => {
  for (const t of Object.keys(DEFAULT_FINES)) {
    const e = generateExplanation(t, { confidence: 0.9, trackId: 3, vehicleType: "car", plateNumber: null });
    assert.ok(e.summary && e.steps.length >= 2, t);
    assert.equal(e.steps.at(-1).label, "Decision");
  }
});

test("risk score grows with severity and fades with age", () => {
  const now = Date.now();
  const recent = scoreHistory([{ severity: "critical", occurredAt: new Date(now) }], now).score;
  const old = scoreHistory([{ severity: "critical", occurredAt: new Date(now - 90 * 864e5) }], now).score;
  const many = scoreHistory(Array.from({ length: 8 }, () => ({ severity: "critical", occurredAt: new Date(now) })), now).score;
  assert.ok(recent > old && many > recent && many <= 100);
  assert.equal(levelFor(80), "habitual");
  assert.equal(levelFor(10), "low");
});

test("fines: defaults and env override", () => {
  assert.equal(fineFor("no_helmet", {}), 1000);
  assert.equal(fineFor("no_helmet", { FINES_JSON: '{"no_helmet":1500}' }), 1500);
  assert.equal(fineFor("no_helmet", { FINES_JSON: "not json" }), 1000);
  assert.equal(fineFor("unknown_type", {}), 500);
});

test("csv escaping, including formula injection", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell(null), "");
  assert.equal(csvRow(["x", 1, "y,z"]), 'x,1,"y,z"\n');
});

test("demo plates come from a small pool (so repeat offenders exist)", () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(pickPlate("car"));
  assert.ok(seen.size <= 15);
});
