import mongoose from "mongoose";

const experimentRunSchema = new mongoose.Schema(
  {
    experimentRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignExperimentRevision",
      required: true
    },
    startedAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    status: { type: String, enum: ["active", "paused", "completed"], required: true },
    winnerVariantKey: { type: String, default: null, maxlength: 32 },
    decisionReason: { type: String, default: null, maxlength: 1_000 },
    decisionSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { _id: false }
);

const adminCampaignExperimentSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    status: {
      type: String,
      enum: ["draft", "active", "paused", "completed", "archived"],
      default: "draft"
    },
    currentRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignExperimentRevision",
      default: null
    },
    revisionCounter: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    runs: { type: [experimentRunSchema], default: [] },
    startedAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    winnerVariantKey: { type: String, default: null, maxlength: 64 },
    decisionReason: { type: String, default: null, maxlength: 1_000 },
    decisionSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

adminCampaignExperimentSchema.index({ campaignId:  1, createdAt: -1 }, { name: "admin_campaign_experiment_campaign_created" });
adminCampaignExperimentSchema.index(
  { campaignId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" },
    name: "admin_campaign_experiment_one_active_per_campaign"
  }
);
adminCampaignExperimentSchema.index({ status: 1, startedAt: 1 }, { name: "admin_campaign_experiment_status_started" });

export const AdminCampaignExperiment =
  mongoose.models.AdminCampaignExperiment ||
  mongoose.model("AdminCampaignExperiment", adminCampaignExperimentSchema);
export default AdminCampaignExperiment;
