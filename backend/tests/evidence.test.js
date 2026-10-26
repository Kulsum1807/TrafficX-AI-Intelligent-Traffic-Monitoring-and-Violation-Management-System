import "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import evidence, { EVIDENCE_DIR } from "../routes/evidence.js";

test("evidence upload: image and clip are stored with matching SHA-256", async (t) => {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.use("/api/evidence", evidence);
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/evidence`;
  const H = { "X-API-Key": process.env.INGEST_API_KEY };
  const created = [];
  t.after(() => {
    server.close();
    created.forEach((f) => fs.rmSync(path.join(EVIDENCE_DIR, path.basename(f)), { force: true }));
  });

  const clip = crypto.randomBytes(5000);
  let r = await fetch(`${base}/clip?cameraId=CAM-T`, { method: "POST", headers: { ...H, "Content-Type": "video/webm" }, body: clip });
  let j = await r.json();
  created.push(j.clipUrl);
  assert.equal(r.status, 201);
  assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(EVIDENCE_DIR, path.basename(j.clipUrl)))).digest("hex"), j.clipHash);

  r = await fetch(`${base}/clip`, { method: "POST", headers: { "Content-Type": "video/webm" }, body: clip });
  assert.equal(r.status, 401);
  r = await fetch(`${base}/clip`, { method: "POST", headers: { ...H, "Content-Type": "text/plain" }, body: "hello" });
  assert.equal(r.status, 400);

  const jpg = `data:image/jpeg;base64,${Buffer.from("fakejpegbytes".repeat(20)).toString("base64")}`;
  r = await fetch(base, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ cameraId: "CAM-T", image: jpg }) });
  j = await r.json();
  created.push(j.imageUrl);
  assert.equal(r.status, 201);
  assert.equal(j.imageHash.length, 64);
  r = await fetch(base, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ image: "data:text/html;base64,AAAA" }) });
  assert.equal(r.status, 400, "non-JPEG rejected");
});
