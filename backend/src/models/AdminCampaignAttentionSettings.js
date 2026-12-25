import mongoose from "mongoose";

export const DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS = Object.freeze({
  maxPopupsPerDay: 2,
  maxPopupsPerSession: 1,
  minPopupIntervalMinutes: 30,
  maxCampaignsPerPage: 20
});

const adminCampaignAttentionSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, default: "global", immutable: true },
    maxPopupsPerDay: { type: Number, min: 0, max: 20, default: 2, validate: Number.isInteger },
    maxPopupsPerSession: { type: Number, min: 0, max: 10, default: 1, validate: Number.isInteger },
    minPopupIntervalMinutes: { type: Number, min: 0, max: 1440, default: 30, validate: Number.isInteger },
    maxCampaignsPerPage: { type: Number, min: 1, max: 50, default: 20, validate: Number.isInteger },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

adminCampaignAttentionSettingsSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_attention_settings_key_unique" });

export const AdminCampaignAttentionSettings =
  mongoose.models.AdminCampaignAttentionSettings ||
  mongoose.model("AdminCampaignAttentionSettings", adminCampaignAttentionSettingsSchema);
export default AdminCampaignAttentionSettings;
