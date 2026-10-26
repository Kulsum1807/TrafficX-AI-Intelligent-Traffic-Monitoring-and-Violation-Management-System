// Tamper-evident evidence chain.
// Every violation stores: seq, prevHash, hash.
//   hash = SHA-256( canonical(record) + prevHash + seq )
// Editing or deleting any past record breaks every hash after it, so
// GET /api/integrity/verify can point at exactly where the chain was altered.
// Review status (verified/rejected) is intentionally NOT hashed: it is workflow
// state, not evidence.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Violation from "../models/Violation.js";

export const GENESIS = "0".repeat(64);

const EVIDENCE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence");

export function canonicalPayload(v) {
  return JSON.stringify({
    code: v.violationCode,
    type: v.type,
    severity: v.severity,
    camera: String(v.camera?._id ?? v.camera),
    vehicle: {
      trackId: v.vehicle?.trackId ?? null,
      vehicleType: v.vehicle?.vehicleType ?? null,
      plateNumber: v.vehicle?.plateNumber ?? null,
      plateConfidence: v.vehicle?.plateConfidence ?? null,
    },
    confidence: v.confidence,
    evidence: {
      imageUrl: v.evidence?.imageUrl ?? null,
      clipUrl: v.evidence?.clipUrl ?? null,
      ...(v.evidence?.imageHash ? { imageHash: v.evidence.imageHash } : {}),
      ...(v.evidence?.clipHash ? { clipHash: v.evidence.clipHash } : {}),
    },
    explanation: v.explanation?.summary
      ? {
          summary: v.explanation.summary,
          steps: (v.explanation.steps || []).map((s) => [s.t, s.label, s.detail]),
        }
      : null,
    occurredAt: new Date(v.occurredAt).toISOString(),
  });
}

export function computeHash(v, prevHash, seq) {
  return crypto
    .createHash("sha256")
    .update(canonicalPayload(v) + "|" + prevHash + "|" + seq)
    .digest("hex");
}

// Serialise sealing so two simultaneous detections can't get the same seq.
let queue = Promise.resolve();

export function createSealedViolation(data) {
  const job = queue.then(async () => {
    const last = await Violation.findOne({ "integrity.seq": { $exists: true } })
      .sort({ "integrity.seq": -1 })
      .select("integrity")
      .lean();
    const seq = last ? last.integrity.seq + 1 : 1;
    const prevHash = last ? last.integrity.hash : GENESIS;
    const doc = new Violation({ ...data, integrity: { seq, prevHash } });
    doc.integrity.hash = computeHash(doc, prevHash, seq);
    return doc.save();
  });
  queue = job.catch(() => {});
  return job;
}

export async function verifyChain() {
  const cursor = Violation.find({ "integrity.seq": { $exists: true } })
    .sort({ "integrity.seq": 1 })
    .lean()
    .cursor();

  let expectedSeq = 1;
  let prevHash = GENESIS;
  let total = 0;
  let broken = null;

  for await (const v of cursor) {
    total++;
    const { seq, hash, prevHash: storedPrev } = v.integrity;
    let reason = null;
    if (seq !== expectedSeq) reason = `Sequence gap: expected #${expectedSeq}, found #${seq} (a record was deleted or inserted)`;
    else if (storedPrev !== prevHash) reason = "Link to the previous record does not match";
    else if (computeHash(v, storedPrev, seq) !== hash) reason = "Record contents no longer match the stored hash (data was modified)";
    if (reason) {
      broken = { seq, violationCode: v.violationCode, reason };
      break;
    }
    prevHash = hash;
    expectedSeq = seq + 1;
  }

  return { ok: !broken, total, headHash: prevHash === GENESIS ? null : prevHash, broken };
}

export async function verifyOne(id) {
  const v = await Violation.findById(id).lean();
  if (!v) return null;
  if (!v.integrity?.hash) return { valid: false, sealed: false, reason: "Record is not sealed" };
  const recomputed = computeHash(v, v.integrity.prevHash, v.integrity.seq);
  if (recomputed !== v.integrity.hash) {
    return { valid: false, sealed: true, seq: v.integrity.seq, reason: "Record contents were modified after sealing" };
  }
  // The evidence files themselves: re-hash what is on disk and compare.
  for (const [urlKey, hashKey, label] of [
    ["imageUrl", "imageHash", "image"],
    ["clipUrl", "clipHash", "clip"],
  ]) {
    const url = v.evidence?.[urlKey];
    const expected = v.evidence?.[hashKey];
    if (!url || !expected) continue;
    const file = path.join(EVIDENCE_DIR, path.basename(url));
    if (!fs.existsSync(file)) {
      return { valid: false, sealed: true, seq: v.integrity.seq, reason: `Evidence ${label} file is missing` };
    }
    const fileHash = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    if (fileHash !== expected) {
      return { valid: false, sealed: true, seq: v.integrity.seq, reason: `Evidence ${label} was modified after sealing` };
    }
  }
  if (v.integrity.seq > 1) {
    const prev = await Violation.findOne({ "integrity.seq": v.integrity.seq - 1 }).select("integrity").lean();
    if (!prev || prev.integrity.hash !== v.integrity.prevHash) {
      return { valid: false, sealed: true, seq: v.integrity.seq, reason: "Previous record is missing or was altered" };
    }
  }
  return { valid: true, sealed: true, seq: v.integrity.seq, hash: v.integrity.hash };
}

// Seals any pre-existing (legacy) violations so upgrading never leaves gaps.
export async function backfillLegacy(generateExplanation) {
  const legacy = await Violation.find({ "integrity.seq": { $exists: false } }).sort({ occurredAt: 1 });
  if (legacy.length === 0) return 0;
  let n = 0;
  for (const doc of legacy) {
    await (queue = queue.then(async () => {
      const last = await Violation.findOne({ "integrity.seq": { $exists: true } })
        .sort({ "integrity.seq": -1 }).select("integrity").lean();
      const seq = last ? last.integrity.seq + 1 : 1;
      const prevHash = last ? last.integrity.hash : GENESIS;
      if (!doc.explanation?.summary) {
        doc.explanation = generateExplanation(doc.type, {
          confidence: doc.confidence,
          trackId: doc.vehicle?.trackId,
          vehicleType: doc.vehicle?.vehicleType,
          plateNumber: doc.vehicle?.plateNumber,
        });
      }
      doc.integrity = { seq, prevHash, hash: computeHash(doc, prevHash, seq) };
      await doc.save();
      n++;
    }).catch((e) => console.error("[integrity] backfill failed:", e.message)));
  }
  return n;
}
