import mongoose from "mongoose";

const adminCampaignPushJobSchema = new mongoose.Schema(
  {
    idempotencyKey: { type: String, required: true, immutable: true, maxlength: 128 },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true, immutable: true },
    revisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignRevision", required: true, immutable: true },
    placementKey: { type: String, enum: ["push.web", "push.native"], default: "push.web", immutable: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    scheduledAt: { type: Date, required: true, immutable: true },
    timezone: { type: String, enum: ["Asia/Aden"], default: "Asia/Aden", immutable: true },
    status: {
      type: String,
      enum: ["scheduled", "processing", "completed", "cancelled", "stopped", "failed"],
      default: "scheduled"
    },
    stopReason: { type: String, default: null, maxlength: 300 },
    cursorAfterUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
    enumerationComplete: { type: Boolean, default: false },
    scannedCount: { type: Number, min: 0, default: 0 },
    eligibleCount: { type: Number, min: 0, default: 0 },
    acceptedCount: { type: Number, min: 0, default: 0 },
    failedCount: { type: Number, min: 0, default: 0 },
    unknownCount: { type: Number, min: 0, default: 0 },
    skippedCount: { type: Number, min: 0, default: 0 },
    leaseOwner: { type: String, default: null, maxlength: 100 },
    leaseExpiresAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignPushJobSchema.index({ idempotencyKey: 1 }, { unique: true, name: "admin_campaign_push_idempotency_unique" });
adminCampaignPushJobSchema.index({ status: 1, scheduledAt: 1, leaseExpiresAt: 1 }, { name: "admin_campaign_push_job_due" });
adminCampaignPushJobSchema.index({ campaignId: 1, createdAt: -1 }, { name: "admin_campaign_push_campaign_created" });

export const AdminCampaignPushJob =
  mongoose.models.AdminCampaignPushJob ||
  mongoose.model("AdminCampaignPushJob", adminCampaignPushJobSchema);
export default AdminCampaignPushJob;
