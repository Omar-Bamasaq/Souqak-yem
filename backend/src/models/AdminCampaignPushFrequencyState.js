import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignPushFrequencyStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, immutable: true, maxlength: 128 },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true, immutable: true },
    subjectKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject key must be a SHA-256 hash" }
    },
    mode: { type: String, required: true, immutable: true, maxlength: 32 },
    periodKey: { type: String, required: true, immutable: true, maxlength: 128 },
    acceptedCount: { type: Number, min: 0, default: 0 },
    unknownCount: { type: Number, min: 0, default: 0 },
    pendingCount: { type: Number, min: 0, default: 0 },
    lastAttemptedAt: { type: Date, default: null },
    cleanupAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignPushFrequencyStateSchema.index(
  { key: 1 },
  { unique: true, name: "admin_campaign_push_frequency_key_unique" }
);
adminCampaignPushFrequencyStateSchema.index(
  { cleanupAt: 1 },
  { expireAfterSeconds: 0, name: "admin_campaign_push_frequency_ttl" }
);

export const AdminCampaignPushFrequencyState =
  mongoose.models.AdminCampaignPushFrequencyState ||
  mongoose.model("AdminCampaignPushFrequencyState", adminCampaignPushFrequencyStateSchema);
export default AdminCampaignPushFrequencyState;
