import jwt from "jsonwebtoken";
import crypto from "crypto";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error("JWT_SECRET is missing or too short (set it in backend/.env)");
  return s;
};

export function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role, username: user.username, name: user.name },
    secret(),
    { expiresIn: process.env.JWT_EXPIRES || "8h" }
  );
}

export function verifyToken(token) {
  const p = jwt.verify(token, secret());
  return { id: p.sub, role: p.role, username: p.username, name: p.name };
}

// Authorization: Bearer <token>, or ?token= (needed for <img>/<video> tags).
function extractToken(req) {
  const h = req.headers.authorization || "";
  if (h.startsWith("Bearer ")) return h.slice(7);
  if (req.query?.token) return String(req.query.token);
  return null;
}

export function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: `Requires role: ${roles.join(" or ")}` });

// auth()            -> any logged-in user
// auth("admin")     -> admins only
export const auth = (...roles) => (roles.length ? [requireAuth, requireRole(...roles)] : [requireAuth]);

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// For the detector: a logged-in officer/admin, OR an external CV service
// presenting the INGEST_API_KEY in the X-API-Key header.
export function ingestAuth(req, res, next) {
  const key = req.headers["x-api-key"];
  if (key && process.env.INGEST_API_KEY && safeEqual(key, process.env.INGEST_API_KEY)) {
    req.user = { id: null, role: "service", username: "cv-service", name: "CV service" };
    return next();
  }
  requireAuth(req, res, () => requireRole("officer", "admin")(req, res, next));
}
