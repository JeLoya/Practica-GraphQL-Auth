import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "./models/User.js";
import { Profile } from "./models/Profile.js";

await mongoose.connect(process.env.MONGODB_URI);

const { ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const existing = await User.findOne({ email: ADMIN_EMAIL.toLowerCase() });

if (!existing) {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const admin = await User.create({
    username: ADMIN_USERNAME,
    email: ADMIN_EMAIL,
    passwordHash,
    role: "ADMIN",
  });
  await Profile.create({ userId: admin._id, firstName: "Admin", lastName: "System" });
  console.log("Admin creado:", admin.email);
} else {
  console.log("Admin ya existía:", existing.email);
}

await mongoose.disconnect();