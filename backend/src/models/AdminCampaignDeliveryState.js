import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignDeliveryStateSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true
    },
    revisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      required: true,
      immutable: true
    },
    subjectType: { type: String, enum: ["user", "device", "session"], required: true, immutable: true },
    subjectKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject key must be a SHA-256 hash" }
    },
    sessionKey: {
      type: String,
      default: null,
      immutable: true,
      validate: {
        validator: (value) => value === null || isCampaignSubjectHash(value),
        message: "Session key must be a SHA-256 hash"
      }
    },
    lastShownAt: { type: Date, default: null },
    shownCount: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    lastDismissedAt: { type: Date, default: null },
    appVersion: { type: String, default: null, maxlength: 64 },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignDeliveryStateSchema.index(
  { campaignId: 1, subjectType: 1, subjectKey: 1 },
  { unique: true, name: "admin_campaign_delivery_subject_unique" }
);
adminCampaignDeliveryStateSchema.index(
  { subjectType: 1, subjectKey: 1, lastShownAt: -1 },
  { name: "admin_campaign_delivery_subject_recent" }
);
adminCampaignDeliveryStateSchema.index({ expiresAt: 1 }, { name: "admin_campaign_delivery_expiry" });

export const AdminCampaignDeliveryState =
  mongoose.models.AdminCampaignDeliveryState ||
  mongoose.model("AdminCampaignDeliveryState", adminCampaignDeliveryStateSchema);
export default AdminCampaignDeliveryState;
