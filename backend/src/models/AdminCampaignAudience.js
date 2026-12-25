import mongoose from "mongoose";
import { validateAdministrativeCampaignRules } from "../utils/adminCampaignTargeting.js";
import { isSafeCampaignText } from "../utils/adminCampaignValidation.js";

const adminCampaignAudienceSchema = new mongoose.Schema(
  {
    audienceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: Number.isInteger
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      validate: { validator: isSafeCampaignText, message: "Unsafe audience name" }
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
      validate: { validator: isSafeCampaignText, message: "Unsafe audience description" }
    },
    rules: { type: mongoose.Schema.Types.Mixed, required: true },
    archivedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

adminCampaignAudienceSchema.pre("validate", function () {
  const error = validateAdministrativeCampaignRules(this.rules, { allowEmpty: false });
  if (error) this.invalidate("rules", error);
});
adminCampaignAudienceSchema.index(
  { audienceId: 1, version: 1 },
  { unique: true, name: "admin_campaign_audience_version_unique" }
);
adminCampaignAudienceSchema.index({ archivedAt: 1, updatedAt: -1 }, { name: "admin_campaign_audience_list" });

export const AdminCampaignAudience =
  mongoose.models.AdminCampaignAudience ||
  mongoose.model("AdminCampaignAudience", adminCampaignAudienceSchema);
export default AdminCampaignAudience;
