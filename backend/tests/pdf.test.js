import "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import { renderChallanPdf, violationLabel } from "../utils/challanPdf.js";

test("challan PDF renders a valid PDF", async () => {
  const challan = { challanNo: "CH-20260101-ABC123", type: "red_light", violationCode: "GJ-01-AB-1234", plateNumber: null, vehicleType: "car", cameraLabel: "CG Road Signal", amount: 5000, currency: "INR", status: "draft", createdAt: new Date() };
  const violation = { occurredAt: new Date(), confidence: 0.92, reviewedBy: "Officer", explanation: { summary: "Car crossed on red.", steps: [{ t: 0, label: "Signal RED", detail: "sampled" }] }, evidence: { imageUrl: "/evidence/missing.jpg" }, integrity: { seq: 3, hash: "a".repeat(64) } };
  const pdf = await renderChallanPdf(challan, violation, { cameraId: "CAM-002" });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length > 1500);
  assert.equal(violationLabel("no_helmet"), "Riding without a helmet");
});
