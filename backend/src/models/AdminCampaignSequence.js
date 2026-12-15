import mongoose from "mongoose";

const sequenceStepSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      maxlength: 64,
      validate: { validator: (value) => /^[a-z0-9_-]+$/.test(value), message: "Invalid sequence step key" }
    },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true },
    trigger: { type: String, enum: ["immediate", "previous_completed"], default: "immediate" },
    waitMs: { type: Number, min: 0, max: 31_536_000_000, default: 0, validate: Number.isInteger }
  },
  { _id: false }
);

const adminCampaignSequenceSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
      validate: { validator: (value) => /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(value), message: "Invalid sequence key" }
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    steps: {
      type: [sequenceStepSchema],
      required: true,
      validate: {
        validator: (steps) => Array.isArray(steps) && steps.length > 0 && steps.length <= 50
          && new Set(steps.map(({ key }) => key)).size === steps.length,
        message: "Sequence steps must be unique"
      }
    },
    entryRules: {
      mode: { type: String, enum: ["manual"], default: "manual" }
    },
    exitRules: {
      mode: { type: String, enum: ["none"], default: "none" }
    },
    cooldownMs: { type: Number, min: 0, max: 31_536_000_000, default: 0, validate: Number.isInteger },
    status: { type: String, enum: ["draft", "active", "paused", "archived"], default: "draft" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true }
  },
  { timestamps: true }
);

adminCampaignSequenceSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_sequence_key_unique" });
adminCampaignSequenceSchema.index({ status: 1 }, { name: "admin_campaign_sequence_status" });

export const AdminCampaignSequence =
  mongoose.models.AdminCampaignSequence ||
  mongoose.model("AdminCampaignSequence", adminCampaignSequenceSchema);
export default AdminCampaignSequence;
