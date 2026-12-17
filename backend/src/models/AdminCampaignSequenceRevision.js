import mongoose from "mongoose";
import { isCampaignKey, isSafeCampaignText } from "../utils/adminCampaignValidation.js";

const sequenceStepSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 64,
      validate: { validator: (value) => /^[a-z0-9_-]+$/.test(value), message: "Invalid sequence step key" }
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      validate: { validator: isSafeCampaignText, message: "Invalid sequence step title" }
    },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true },
    campaignRevisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignRevision", required: true },
    placementKey: {
      type: String,
      required: true,
      validate: { validator: isCampaignKey, message: "Invalid sequence placement key" }
    },
    waitMs: { type: Number, min: 0, max: 90 * 24 * 60 * 60_000, default: 0, validate: Number.isInteger },
    condition: {
      type: String,
      enum: ["always", "account_unverified", "no_active_store"],
      default: "always"
    },
    onConditionFalse: { type: String, enum: ["wait", "skip", "exit"], default: "skip" }
  },
  { _id: false }
);

const adminCampaignSequenceRevisionSchema = new mongoose.Schema(
  {
    sequenceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignSequence",
      required: true,
      immutable: true,
      index: true
    },
    version: { type: Number, min: 1, required: true, immutable: true, validate: Number.isInteger },
    entryEvent: {
      type: String,
      enum: ["user_registered"],
      default: "user_registered",
      immutable: true
    },
    exitGoal: {
      type: String,
      enum: ["none", "verified_account", "active_store"],
      default: "none",
      immutable: true
    },
    expiresAfterDays: { type: Number, min: 1, max: 365, required: true, immutable: true, validate: Number.isInteger },
    cooldownDays: { type: Number, min: 0, max: 365, default: 0, immutable: true, validate: Number.isInteger },
    steps: {
      type: [sequenceStepSchema],
      required: true,
      validate: {
        validator: (steps) => Array.isArray(steps)
          && steps.length > 0
          && steps.length <= 20
          && new Set(steps.map(({ key }) => key)).size === steps.length
          && new Set(steps.map(({ campaignId }) => String(campaignId))).size === steps.length,
        message: "A sequence revision requires 1-20 unique steps and campaigns"
      }
    },
    changeSummary: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1_000,
      validate: { validator: isSafeCampaignText, message: "Invalid sequence change summary" }
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true }
  },
  { timestamps: true }
);

adminCampaignSequenceRevisionSchema.index(
  { sequenceId: 1, version: 1 },
  { unique: true, name: "admin_campaign_sequence_revision_unique" }
);
adminCampaignSequenceRevisionSchema.index(
  { "steps.campaignId": 1 },
  { name: "admin_campaign_sequence_revision_campaign" }
);
adminCampaignSequenceRevisionSchema.pre("save", function rejectSequenceRevisionMutation() {
  if (!this.isNew) throw new Error("Campaign sequence revisions are immutable.");
});
for (const operation of ["updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "findOneAndUpdate", "findOneAndDelete"]) {
  adminCampaignSequenceRevisionSchema.pre(operation, function rejectSequenceRevisionQueryMutation() {
    throw new Error("Campaign sequence revisions are immutable.");
  });
}

export const AdminCampaignSequenceRevision =
  mongoose.models.AdminCampaignSequenceRevision ||
  mongoose.model("AdminCampaignSequenceRevision", adminCampaignSequenceRevisionSchema);
export default AdminCampaignSequenceRevision;
