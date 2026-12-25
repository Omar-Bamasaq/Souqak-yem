import mongoose from "mongoose";
import { isCampaignKey, isSafeCampaignText } from "../utils/adminCampaignValidation.js";

const adminCampaignSequenceSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
      immutable: true,
      validate: { validator: isCampaignKey, message: "Invalid campaign sequence key" }
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      validate: { validator: isSafeCampaignText, message: "Invalid campaign sequence name" }
    },
    priority: { type: Number, min: 0, max: 1_000, default: 100, validate: Number.isInteger },
    status: { type: String, enum: ["draft", "active", "paused", "archived"], default: "draft" },
    currentRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignSequenceRevision",
      default: null
    },
    revisionCounter: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    activatedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

adminCampaignSequenceSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_sequence_key_unique" });
adminCampaignSequenceSchema.index({ status: 1, priority: -1, createdAt: 1 }, { name: "admin_campaign_sequence_status_priority" });

export const AdminCampaignSequence =
  mongoose.models.AdminCampaignSequence ||
  mongoose.model("AdminCampaignSequence", adminCampaignSequenceSchema);
export default AdminCampaignSequence;
