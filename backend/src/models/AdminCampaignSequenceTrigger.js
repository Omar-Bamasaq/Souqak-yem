import mongoose from "mongoose";

const adminCampaignSequenceTriggerSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, immutable: true, maxlength: 128 },
    eventType: { type: String, enum: ["user_registered"], required: true, immutable: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    occurredAt: { type: Date, required: true, immutable: true },
    status: { type: String, enum: ["pending", "processed", "ignored"], default: "pending" },
    enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignSequenceEnrollment", default: null },
    resultReason: { type: String, default: null, maxlength: 64 },
    processedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignSequenceTriggerSchema.index({ eventId: 1 }, { unique: true, name: "admin_campaign_sequence_trigger_event_unique" });
adminCampaignSequenceTriggerSchema.index({ status: 1, occurredAt: 1 }, { name: "admin_campaign_sequence_trigger_pending" });
adminCampaignSequenceTriggerSchema.index({ userId: 1, occurredAt: -1 }, { name: "admin_campaign_sequence_trigger_user_recent" });

export const AdminCampaignSequenceTrigger =
  mongoose.models.AdminCampaignSequenceTrigger ||
  mongoose.model("AdminCampaignSequenceTrigger", adminCampaignSequenceTriggerSchema);
export default AdminCampaignSequenceTrigger;
