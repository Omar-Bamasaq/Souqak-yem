import mongoose from "mongoose";

const adminCampaignPushRecipientSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignPushJob", required: true, immutable: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    status: {
      type: String,
      enum: ["pending", "processing", "accepted", "failed", "unknown", "skipped"],
      default: "pending"
    },
    attemptCount: { type: Number, min: 0, default: 0 },
    frequencyKey: { type: String, default: null, maxlength: 128 },
    nextAttemptAt: { type: Date, default: null },
    leaseExpiresAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    resultCode: { type: String, default: null, maxlength: 64 },
    completedAt: { type: Date, default: null },
    cleanupAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignPushRecipientSchema.index(
  { jobId: 1, userId: 1 },
  { unique: true, name: "admin_campaign_push_recipient_unique" }
);
adminCampaignPushRecipientSchema.index(
  { jobId: 1, status: 1, nextAttemptAt: 1 },
  { name: "admin_campaign_push_recipient_pending" }
);
adminCampaignPushRecipientSchema.index(
  { cleanupAt: 1 },
  { expireAfterSeconds: 0, name: "admin_campaign_push_recipient_ttl" }
);

export const AdminCampaignPushRecipient =
  mongoose.models.AdminCampaignPushRecipient ||
  mongoose.model("AdminCampaignPushRecipient", adminCampaignPushRecipientSchema);
export default AdminCampaignPushRecipient;
