import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const EVIDENCE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence");

const LABEL = {
  red_light: "Red light violation",
  no_helmet: "Riding without a helmet",
  triple_riding: "Triple riding",
  wrong_side: "Wrong-side driving",
  stop_line: "Stop-line violation",
  distracted_driving: "Distracted driving",
  no_plate: "Missing / unreadable number plate",
  overspeeding: "Over-speeding",
};
export const violationLabel = (t) => LABEL[t] || t;

function row(doc, label, value) {
  const y = doc.y;
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#555").text(label, 50, y, { width: 150 });
  doc.font("Helvetica").fontSize(11).fillColor("#111").text(String(value ?? "-"), 210, y, { width: 330 });
  doc.moveDown(0.5);
}

// Returns a Buffer containing the challan PDF.
export function renderChallanPdf(challan, violation, camera = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: `Challan ${challan.challanNo}` } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.font("Helvetica-Bold").fontSize(20).fillColor("#0B111E").text("TrafficX AI", 50, 50);
    doc.font("Helvetica").fontSize(10).fillColor("#666").text("Traffic violation notice (e-challan)", 50, 75);
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#111").text(challan.challanNo, 380, 52, { width: 165, align: "right" });
    const draft = challan.status !== "issued";
    doc.font("Helvetica-Bold").fontSize(10).fillColor(draft ? "#B45309" : "#047857")
      .text(draft ? `STATUS: ${challan.status.toUpperCase()} (not yet issued)` : "STATUS: ISSUED", 330, 70, { width: 215, align: "right" });
    doc.moveTo(50, 98).lineTo(545, 98).strokeColor("#CCC").stroke();
    doc.y = 112;

    row(doc, "Violation", violationLabel(challan.type));
    row(doc, "Violation ID", challan.violationCode);
    row(doc, "Date and time", new Date(violation?.occurredAt || challan.createdAt).toLocaleString("en-IN"));
    row(doc, "Location / camera", `${challan.cameraLabel || "-"}${camera.cameraId ? ` (${camera.cameraId})` : ""}`);
    row(doc, "Vehicle number", challan.plateNumber || "Not read (manual identification required)");
    row(doc, "Vehicle type", challan.vehicleType);
    row(doc, "Detection confidence", violation?.confidence != null ? `${Math.round(violation.confidence * 100)}%` : "-");
    row(doc, "Reviewed by", violation?.reviewedBy || "-");
    doc.moveDown(0.3);
    doc.font("Helvetica-Bold").fontSize(13).fillColor("#111").text(`Fine amount: ${challan.currency} ${challan.amount.toLocaleString("en-IN")}`, 50, doc.y);
    doc.moveDown(0.8);

    if (violation?.explanation?.summary) {
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#111").text("Why this was flagged");
      doc.font("Helvetica").fontSize(10).fillColor("#333").text(violation.explanation.summary);
      for (const s of violation.explanation.steps || []) {
        doc.fontSize(9).fillColor("#555").text(`  +${s.t}s  ${s.label}: ${s.detail}`);
      }
      doc.moveDown(0.8);
    }

    const imageUrl = violation?.evidence?.imageUrl;
    if (imageUrl) {
      const file = path.join(EVIDENCE_DIR, path.basename(imageUrl));
      if (fs.existsSync(file)) {
        try {
          doc.font("Helvetica-Bold").fontSize(11).fillColor("#111").text("Evidence frame");
          doc.moveDown(0.3);
          doc.image(file, { fit: [495, 240] });
          doc.moveDown(0.5);
        } catch {
          /* unreadable image: skip it */
        }
      }
    }

    if (violation?.integrity?.hash) {
      doc.font("Courier").fontSize(8).fillColor("#666")
        .text(`Evidence seal #${violation.integrity.seq}  SHA-256 ${violation.integrity.hash}`, 50, doc.y, { width: 495 });
    }
    doc.moveDown(1);
    doc.font("Helvetica-Oblique").fontSize(8).fillColor("#888")
      .text("Generated from an AI-assisted detection that was reviewed by an officer. This document is a draft notice from a demonstration system and does not itself collect payment or establish liability.", 50, doc.y, { width: 495 });
    doc.end();
  });
}
