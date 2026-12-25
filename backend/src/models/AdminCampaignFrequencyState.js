import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignFrequencyStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, immutable: true, maxlength: 128 },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true, immutable: true },
    revisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignRevision", required: true, immutable: true },
    subjectType: { type: String, enum: ["user", "visitor"], required: true, immutable: true },
    subjectKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject key must be a SHA-256 hash" }
    },
    mode: {
      type: String,
      enum: ["once", "once_per_revision", "once_per_app_version", "per_session", "daily", "weekly", "custom_window", "cooldown"],
      required: true,
      immutable: true
    },
    periodKey: { type: String, required: true, immutable: true, maxlength: 128 },
    shownCount: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    pendingCount: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    lastShownAt: { type: Date, default: null },
    lastDismissedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignFrequencyStateSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_frequency_key_unique" });
adminCampaignFrequencyStateSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0, name: "admin_campaign_frequency_ttl" });

export const AdminCampaignFrequencyState =
  mongoose.models.AdminCampaignFrequencyState ||
  mongoose.model("AdminCampaignFrequencyState", adminCampaignFrequencyStateSchema);
export default AdminCampaignFrequencyState;
