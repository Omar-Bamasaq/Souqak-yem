import mongoose from "mongoose";
import { ADMIN_CAMPAIGN_STATUSES, ADMIN_CAMPAIGN_TYPES } from "../config/adminCampaigns.js";
import { isCampaignKey, isSafeCampaignText } from "../utils/adminCampaignValidation.js";

const adminCampaignSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      validate: { validator: isCampaignKey, message: "Invalid administrative campaign key" }
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      validate: { validator: isSafeCampaignText, message: "Campaign name contains unsafe content" }
    },
    type: { type: String, enum: ADMIN_CAMPAIGN_TYPES, required: true },
    status: { type: String, enum: ADMIN_CAMPAIGN_STATUSES, default: "draft", immutable: true },
    priority: { type: Number, min: 0, max: 1_000, default: 100, validate: Number.isInteger },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
      validate: { validator: (value) => /^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(value), message: "Invalid timezone" }
    },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    currentRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      default: null,
      immutable: true
    },
    revisionCounter: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    emergencyStopped: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignSchema.pre("validate", function () {
  if (this.isNew && this.status !== "draft") {
    this.invalidate("status", "Administrative campaigns must be created in draft status");
  }
  if (this.startAt && this.endAt && this.endAt <= this.startAt) {
    this.invalidate("endAt", "endAt must be later than startAt");
  }
});

adminCampaignSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_key_unique" });
adminCampaignSchema.index({ status: 1, startAt: 1, endAt: 1 }, { name: "admin_campaign_window" });
adminCampaignSchema.index({ type: 1, status: 1, priority: -1 }, { name: "admin_campaign_type_status_priority" });
adminCampaignSchema.index({ ownerId: 1, updatedAt: -1 }, { name: "admin_campaign_owner_updated" });

export const AdminCampaign =
  mongoose.models.AdminCampaign || mongoose.model("AdminCampaign", adminCampaignSchema);
export default AdminCampaign;
