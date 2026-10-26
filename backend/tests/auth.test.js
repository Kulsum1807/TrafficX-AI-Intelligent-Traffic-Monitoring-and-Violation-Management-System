import "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import bcrypt from "bcryptjs";
import { signToken, auth, ingestAuth, verifyToken } from "../middleware/auth.js";

function startApp() {
  const app = express();
  app.get("/any", ...auth(), (req, res) => res.json({ user: req.user.username }));
  app.get("/admin", ...auth("admin"), (req, res) => res.json({ ok: true }));
  app.post("/ingest", ingestAuth, (req, res) => res.json({ by: req.user.role }));
  const server = app.listen(0);
  return { server, base: `http://localhost:${server.address().port}` };
}
const tok = (role) => signToken({ _id: "abc123", role, username: `${role}1`, name: role });
const call = (base, path, { token, key, method = "GET", q = "" } = {}) =>
  fetch(base + path + q, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(key ? { "X-API-Key": key } : {}) } }).then((r) => r.status);

test("authentication and roles", async (t) => {
  const { server, base } = startApp();
  t.after(() => server.close());
  assert.equal(await call(base, "/any"), 401);
  assert.equal(await call(base, "/any", { token: "garbage" }), 401);
  assert.equal(await call(base, "/any", { token: tok("viewer") }), 200);
  assert.equal(await call(base, "/any", { q: `?token=${tok("viewer")}` }), 200, "?token= works for img/video/download links");
  assert.equal(await call(base, "/admin", { token: tok("officer") }), 403);
  assert.equal(await call(base, "/admin", { token: tok("admin") }), 200);
  assert.equal(await call(base, "/ingest", { token: tok("viewer"), method: "POST" }), 403);
  assert.equal(await call(base, "/ingest", { token: tok("officer"), method: "POST" }), 200);
  assert.equal(await call(base, "/ingest", { key: process.env.INGEST_API_KEY, method: "POST" }), 200);
  assert.equal(await call(base, "/ingest", { key: "wrong", method: "POST" }), 401);
});

test("passwords and tokens", async () => {
  const hash = await bcrypt.hash("S3cret-pass", 10);
  assert.equal(await bcrypt.compare("S3cret-pass", hash), true);
  assert.equal(await bcrypt.compare("nope", hash), false);
  assert.equal(verifyToken(tok("officer")).role, "officer");
});
