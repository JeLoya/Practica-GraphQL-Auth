import mongoose from "mongoose";

const accessLogSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["SUCCESS", "FAILED"], required: true },
    reason: { type: String, default: null },
  },
  { timestamps: true }
);

export const AccessLog = mongoose.model("AccessLog", accessLogSchema);