import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "./models/User.js";

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 8) {
  console.log(
    "Usage: node resetPassword.js <username> <new-password, 8+ characters>",
  );
  process.exit(1);
}

await mongoose.connect(
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/smart_traffic",
);
const user = await User.findOne({ username: username.toLowerCase() });
if (!user) {
  const all = await User.find().select("username role");
  console.log(
    "No such user. Existing users:",
    all.map((u) => `${u.username} (${u.role})`).join(", "),
  );
  await mongoose.disconnect();
  process.exit(1);
}
user.passwordHash = await bcrypt.hash(password, 10);
user.active = true;
await user.save();
console.log(
  `Password reset for "${user.username}" (${user.role}). You can log in now.`,
);
await mongoose.disconnect();
