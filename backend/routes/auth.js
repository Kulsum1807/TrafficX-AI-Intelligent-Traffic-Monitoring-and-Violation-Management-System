import { Router } from "express";
import bcrypt from "bcryptjs";
import User, { ROLES } from "../models/User.js";
import { signToken, auth } from "../middleware/auth.js";
import { audit } from "../utils/audit.js";

const router = Router();

// ---- simple brute-force protection: 5 failures / 15 min per ip+username ----
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const keyOf = (req, username) => `${req.ip}|${String(username).toLowerCase()}`;
function tooMany(key) {
  const f = failures.get(key);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return f.count >= 5;
}
function noteFailure(key) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first > WINDOW_MS) failures.set(key, { count: 1, first: Date.now() });
  else f.count++;
}

const publicUser = (u) => ({
  id: u._id,
  username: u.username,
  name: u.name,
  role: u.role,
  active: u.active,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
});

// POST /api/auth/login  { username, password }
router.post("/login", async (req, res) => {
  const { username = "", password = "" } = req.body || {};
  const key = keyOf(req, username);
  if (tooMany(key)) {
    audit(req, "login_blocked", {}, { username });
    return res.status(429).json({ error: "Too many failed attempts. Try again in 15 minutes." });
  }

  const user = await User.findOne({ username: String(username).toLowerCase().trim() });
  const ok = user && user.active && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) {
    noteFailure(key);
    audit(req, "login_failed", {}, { username });
    return res.status(401).json({ error: "Invalid username or password" });
  }

  failures.delete(key);
  user.lastLoginAt = new Date();
  await user.save();
  req.user = { id: user._id, username: user.username, role: user.role };
  audit(req, "login", { type: "user", id: user._id });
  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /api/auth/me
router.get("/me", ...auth(), async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user || !user.active) return res.status(401).json({ error: "Account disabled" });
  res.json(publicUser(user));
});

// POST /api/auth/me/password  { currentPassword, newPassword }
router.post("/me/password", ...auth(), async (req, res) => {
  const { currentPassword = "", newPassword = "" } = req.body || {};
  if (newPassword.length < 8) return res.status(400).json({ error: "New password must be at least 8 characters" });
  const user = await User.findById(req.user.id);
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();
  audit(req, "password_changed", { type: "user", id: user._id });
  res.json({ ok: true });
});

// ---- user management (admin only) ----
router.get("/users", ...auth("admin"), async (req, res) => {
  const users = await User.find().sort({ createdAt: 1 });
  res.json(users.map(publicUser));
});

router.post("/users", ...auth("admin"), async (req, res) => {
  const { username = "", name = "", password = "", role = "viewer" } = req.body || {};
  if (!/^[a-z0-9._-]{3,30}$/i.test(username)) return res.status(400).json({ error: "Username: 3-30 letters, digits, . _ -" });
  if (!name.trim()) return res.status(400).json({ error: "Name is required" });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
  if (!ROLES.includes(role)) return res.status(400).json({ error: `Role must be one of ${ROLES.join(", ")}` });
  try {
    const user = await User.create({
      username,
      name,
      role,
      passwordHash: await bcrypt.hash(password, 10),
    });
    audit(req, "user_created", { type: "user", id: user._id }, { username: user.username, role });
    res.status(201).json(publicUser(user));
  } catch (err) {
    res.status(err.code === 11000 ? 409 : 400).json({ error: err.code === 11000 ? "Username already exists" : err.message });
  }
});

router.patch("/users/:id", ...auth("admin"), async (req, res) => {
  const { role, active, password, name } = req.body || {};
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (String(user._id) === String(req.user.id) && (active === false || (role && role !== "admin"))) {
    return res.status(400).json({ error: "You cannot disable or demote your own account" });
  }
  const changes = {};
  if (role) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });
    user.role = role;
    changes.role = role;
  }
  if (typeof active === "boolean") {
    user.active = active;
    changes.active = active;
  }
  if (name) {
    user.name = name;
    changes.name = name;
  }
  if (password) {
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
    user.passwordHash = await bcrypt.hash(password, 10);
    changes.passwordReset = true;
  }
  await user.save();
  audit(req, "user_updated", { type: "user", id: user._id }, { username: user.username, ...changes });
  res.json(publicUser(user));
});

export default router;
