import mongoose from "mongoose";

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  sessionId: { type: String, required: true },
  token: { type: String, required: true, unique: true, select: false },
  platform: { type: String, enum: ["android", "ios"], required: true },
  appVersion: { type: String, maxlength: 32, default: null },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ userId: 1, sessionId: 1 });
export default mongoose.models.NativePushDevice || mongoose.model("NativePushDevice", schema);
