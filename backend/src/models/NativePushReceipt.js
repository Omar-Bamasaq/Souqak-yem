import mongoose from "mongoose";

const schema = new mongoose.Schema({
  ticketId: { type: String, required: true, unique: true },
  deviceId: { type: mongoose.Schema.Types.ObjectId, required: true },
  deviceSessionId: { type: String, required: true },
  deviceUpdatedAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "delivered", "failed", "unknown"], default: "pending" },
  attempts: { type: Number, default: 0 },
  nextCheckAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

schema.index({ status: 1, nextCheckAt: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export default mongoose.models.NativePushReceipt || mongoose.model("NativePushReceipt", schema);
