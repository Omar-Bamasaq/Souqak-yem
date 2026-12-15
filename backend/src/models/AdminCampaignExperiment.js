import mongoose from "mongoose";

const experimentVariantSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
      validate: { validator: (value) => /^[a-z0-9_-]+$/.test(value), message: "Invalid variant key" }
    },
    revisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      required: true
    },
    allocation: { type: Number, min: 0, max: 100, required: true, validate: Number.isInteger }
  },
  { _id: false }
);

const adminCampaignExperimentSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true,
      index: true
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    variants: {
      type: [experimentVariantSchema],
      required: true,
      validate: {
        validator: (variants) => {
          if (!Array.isArray(variants) || variants.length < 2 || variants.length > 10) return false;
          if (new Set(variants.map(({ key }) => key)).size !== variants.length) return false;
          return variants.reduce((sum, variant) => sum + variant.allocation, 0) === 100;
        },
        message: "Experiment variants must be unique and allocate exactly 100%"
      }
    },
    allocation: { type: String, enum: ["fixed"], default: "fixed" },
    status: { type: String, enum: ["draft", "active", "paused", "ended", "archived"], default: "draft" },
    decisionRule: {
      type: String,
      enum: ["manual"],
      default: "manual"
    },
    winnerVariantId: { type: String, default: null, maxlength: 64 },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignExperimentSchema.pre("validate", function () {
  if (this.winnerVariantId && !this.variants.some(({ key }) => key === this.winnerVariantId)) {
    this.invalidate("winnerVariantId", "Winner must reference an experiment variant");
  }
});

adminCampaignExperimentSchema.index(
  { campaignId: 1, name: 1 },
  { unique: true, name: "admin_campaign_experiment_name_unique" }
);
adminCampaignExperimentSchema.index({ campaignId: 1, status: 1 }, { name: "admin_campaign_experiment_status" });
adminCampaignExperimentSchema.index({ status: 1, startedAt: 1 }, { name: "admin_campaign_experiment_started" });

export const AdminCampaignExperiment =
  mongoose.models.AdminCampaignExperiment ||
  mongoose.model("AdminCampaignExperiment", adminCampaignExperimentSchema);
export default AdminCampaignExperiment;
