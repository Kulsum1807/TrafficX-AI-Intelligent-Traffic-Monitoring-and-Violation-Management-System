import bcrypt from "bcryptjs";
import User from "../models/User.js";

// First run: create the initial admin from env so you can log in.
export async function ensureAdmin() {
  if ((await User.countDocuments()) > 0) return;
  const username = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "admin123";
  await User.create({
    username,
    name: "Administrator",
    role: "admin",
    passwordHash: await bcrypt.hash(password, 10),
  });
  console.log(`[auth] created initial admin "${username}"`);
  if (password === "admin123") {
    console.warn("[auth] WARNING: the admin password is the default. Change ADMIN_PASSWORD in .env, or change it in the app.");
  }
}
