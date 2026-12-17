import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignExperimentAssignmentSchema = new mongoose.Schema(
  {
    experimentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignExperiment",
      required: true,
      immutable: true
    },
    experimentRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignExperimentRevision",
      required: true,
      immutable: true
    },
    subjectHash: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Invalid experiment subject hash" }
    },
    variantKey: { type: String, required: true, immutable: true, maxlength: 32 },
    campaignRevisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      required: true,
      immutable: true
    },
    assignedAt: { type: Date, required: true, immutable: true }
  },
  { timestamps: false, versionKey: false }
);

adminCampaignExperimentAssignmentSchema.index(
  { experimentId: 1, experimentRevisionId: 1, subjectHash: 1 },
  { unique: true, name: "admin_campaign_experiment_assignment_unique" }
);
adminCampaignExperimentAssignmentSchema.index(
  { experimentId: 1, experimentRevisionId: 1, variantKey: 1 },
  { name: "admin_campaign_experiment_assignment_variant" }
);

export const AdminCampaignExperimentAssignment =
  mongoose.models.AdminCampaignExperimentAssignment ||
  mongoose.model("AdminCampaignExperimentAssignment", adminCampaignExperimentAssignmentSchema);
export default AdminCampaignExperimentAssignment;
