import mongoose from "mongoose";

const adminCampaignEmergencyStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      enum: ["global"],
      required: true,
      immutable: true
    },
    enabled: { type: Boolean, required: true, default: false },
    reason: { type: String, default: null, maxlength: 1_000 },
    activatedAt: { type: Date, default: null },
    activatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

adminCampaignEmergencyStateSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_emergency_key_unique" });

export const AdminCampaignEmergencyState =
  mongoose.models.AdminCampaignEmergencyState ||
  mongoose.model("AdminCampaignEmergencyState", adminCampaignEmergencyStateSchema);
export default AdminCampaignEmergencyState;
