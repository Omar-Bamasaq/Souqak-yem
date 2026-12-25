import mongoose from "mongoose";
import { isSafeCampaignText } from "../utils/adminCampaignValidation.js";

const variantSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 32,
      validate: { validator: (value) => /^[a-z0-9_-]+$/.test(value), message: "Invalid experiment variant key" }
    },
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      validate: { validator: isSafeCampaignText, message: "Invalid experiment variant label" }
    },
    revisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      required: true
    },
    allocation: {
      type: Number,
      min: 1,
      max: 99,
      required: true,
      validate: Number.isInteger
    }
  },
  { _id: false }
);

const adminCampaignExperimentRevisionSchema = new mongoose.Schema(
  {
    experimentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignExperiment",
      required: true,
      immutable: true,
      index: true
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true
    },
    version: { type: Number, min: 1, required: true, immutable: true, validate: Number.isInteger },
    variants: {
      type: [variantSchema],
      required: true,
      validate: {
        validator: (variants) => Array.isArray(variants)
          && variants.length === 2
          && new Set(variants.map(({ key }) => key)).size === variants.length
          && new Set(variants.map(({ revisionId }) => String(revisionId))).size === variants.length
          && variants.every(({ allocation }) => Number.isInteger(allocation) && allocation > 0)
          && variants.reduce((sum, { allocation }) => sum + allocation, 0) === 100,
        message: "Experiments require two unique variants whose integer allocations total 100%"
      }
    },
    primaryMetric: {
      type: String,
      enum: ["unique_ctr", "unique_conversion_rate"],
      required: true,
      immutable: true
    },
    minimumUniqueViewers: { type: Number, min: 20, max: 10_000, required: true, immutable: true, validate: Number.isInteger },
    durationDays: { type: Number, min: 7, max: 90, required: true, immutable: true, validate: Number.isInteger },
    significanceAlpha: { type: Number, enum: [0.05], default: 0.05, immutable: true },
    decisionRule: {
      type: String,
      enum: ["fisher_exact_two_sided"],
      default: "fisher_exact_two_sided",
      immutable: true
    },
    changeSummary: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1_000,
      validate: { validator: isSafeCampaignText, message: "Invalid experiment change summary" }
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true }
  },
  { timestamps: true }
);

adminCampaignExperimentRevisionSchema.index(
  { experimentId: 1, version: 1 },
  { unique: true, name: "admin_campaign_experiment_revision_unique" }
);
adminCampaignExperimentRevisionSchema.index(
  { campaignId: 1, createdAt: -1 },
  { name: "admin_campaign_experiment_revision_campaign_created" }
);

adminCampaignExperimentRevisionSchema.pre("save", function rejectExperimentRevisionMutation() {
  if (!this.isNew) throw new Error("Campaign experiment revisions are immutable.");
});
for (const operation of ["updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "findOneAndUpdate", "findOneAndDelete"]) {
  adminCampaignExperimentRevisionSchema.pre(operation, function rejectExperimentRevisionQueryMutation() {
    throw new Error("Campaign experiment revisions are immutable.");
  });
}

export const AdminCampaignExperimentRevision =
  mongoose.models.AdminCampaignExperimentRevision ||
  mongoose.model("AdminCampaignExperimentRevision", adminCampaignExperimentRevisionSchema);
export default AdminCampaignExperimentRevision;
