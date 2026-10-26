import "dotenv/config";
import express from "express";
import cors from "cors";
import http from "http";

import { connectDB } from "./config/db.js";
import { initSocket } from "./sockets/index.js";
import { startDetectionSimulator } from "./simulator/detectionSimulator.js";

import cameraRoutes from "./routes/cameras.js";
import violationRoutes from "./routes/violations.js";
import dashboardRoutes from "./routes/dashboard.js";
import integrityRoutes from "./routes/integrity.js";
import offenderRoutes from "./routes/offenders.js";
import evidenceRoutes, { EVIDENCE_DIR } from "./routes/evidence.js";
import streamRoutes, { STREAMS_DIR } from "./routes/streams.js";
import authRoutes from "./routes/auth.js";
import auditRoutes from "./routes/audit.js";
import { requireAuth } from "./middleware/auth.js";
import { ensureAdmin } from "./utils/bootstrap.js";
import challanRoutes from "./routes/challans.js";
import alertRoutes from "./routes/alerts.js";
import reportRoutes from "./routes/reports.js";
import swaggerUi from "swagger-ui-express";
import openapi from "./docs/openapi.js";
import { backfillLegacy } from "./utils/integrity.js";
import { generateExplanation } from "./utils/explain.js";

const {
  PORT = 5000,
  MONGO_URI = "mongodb://127.0.0.1:27017/smart_traffic",
  CLIENT_ORIGIN = "http://localhost:5173",
  SIMULATE = "true",
  SIMULATION_INTERVAL_MS = "4000",
} = process.env;

// Express 4 does not catch errors thrown inside async handlers; log instead of crashing.
process.on("unhandledRejection", (err) => console.error("[unhandledRejection]", err));

async function main() {
  await connectDB(MONGO_URI);

  await ensureAdmin();

  // Seal any violations created before the hash chain existed.
  const sealed = await backfillLegacy(generateExplanation);
  if (sealed > 0) console.log(`[integrity] sealed ${sealed} existing violations into the chain`);

  const app = express();
  app.use(cors({ origin: CLIENT_ORIGIN }));
  app.use(express.json({ limit: "5mb" }));

  const httpServer = http.createServer(app);
  const io = initSocket(httpServer, CLIENT_ORIGIN);
  app.set("io", io);

  app.get("/api/health", (req, res) => res.json({ ok: true }));
  app.use("/api/cameras", cameraRoutes);
  app.use("/api/violations", violationRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/integrity", integrityRoutes);
  app.use("/api/offenders", offenderRoutes);
  app.use("/api/evidence", evidenceRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/audit", auditRoutes);
  app.use("/api/challans", challanRoutes);
  app.use("/api/alerts", alertRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: "TrafficX AI API" }));
  app.use("/evidence", requireAuth, express.static(EVIDENCE_DIR));
  app.use("/api/streams", streamRoutes);
  app.use(
    "/streams",
    requireAuth,
    express.static(STREAMS_DIR, { setHeaders: (res) => res.setHeader("Cache-Control", "no-store") })
  );

  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  httpServer.listen(PORT, () => {
    console.log(`[server] listening on http://localhost:${PORT}`);
  });

  if (SIMULATE === "true") {
    startDetectionSimulator(io, Number(SIMULATION_INTERVAL_MS));
  }
}

main();
