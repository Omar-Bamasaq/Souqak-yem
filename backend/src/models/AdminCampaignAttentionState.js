import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignAttentionStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, immutable: true, maxlength: 128 },
    subjectType: { type: String, enum: ["user", "visitor"], required: true, immutable: true },
    subjectKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject key must be a SHA-256 hash" }
    },
    scope: { type: String, enum: ["daily_popup", "session_popup", "page"], required: true, immutable: true },
    periodKey: { type: String, required: true, immutable: true, maxlength: 128 },
    shownCount: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    pendingCount: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    shownCampaignIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign" }],
    lastShownAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignAttentionStateSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_attention_key_unique" });
adminCampaignAttentionStateSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0, name: "admin_campaign_attention_ttl" });

export const AdminCampaignAttentionState =
  mongoose.models.AdminCampaignAttentionState ||
  mongoose.model("AdminCampaignAttentionState", adminCampaignAttentionStateSchema);
export default AdminCampaignAttentionState;
