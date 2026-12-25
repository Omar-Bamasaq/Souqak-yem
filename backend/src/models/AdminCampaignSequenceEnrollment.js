import mongoose from "mongoose";

const stepHistorySchema = new mongoose.Schema(
  {
    stepKey: { type: String, required: true, maxlength: 64 },
    outcome: { type: String, enum: ["impressed", "skipped_condition"], required: true },
    occurredAt: { type: Date, required: true }
  },
  { _id: false }
);

const adminCampaignSequenceEnrollmentSchema = new mongoose.Schema(
  {
    sequenceId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignSequence", required: true, immutable: true },
    sequenceRevisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignSequenceRevision", required: true, immutable: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    entryEventId: { type: String, required: true, immutable: true, maxlength: 128 },
    status: { type: String, enum: ["active", "completed", "exited", "expired"], default: "active" },
    currentStepIndex: { type: Number, min: 0, required: true, default: 0, validate: Number.isInteger },
    enteredAt: { type: Date, required: true, immutable: true },
    nextStepAt: { type: Date, required: true },
    lastStepCompletedAt: { type: Date, default: null },
    pendingReservationId: { type: String, default: null, maxlength: 64 },
    pendingReservationExpiresAt: { type: Date, default: null },
    stepHistory: { type: [stepHistorySchema], default: [] },
    completedAt: { type: Date, default: null },
    exitReason: { type: String, default: null, maxlength: 64 },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminCampaignSequenceEnrollmentSchema.index(
  { entryEventId: 1 },
  { unique: true, name: "admin_campaign_sequence_enrollment_entry_unique" }
);
adminCampaignSequenceEnrollmentSchema.index(
  { sequenceId: 1, userId: 1 },
  { unique: true, name: "admin_campaign_sequence_enrollment_sequence_user_unique" }
);
adminCampaignSequenceEnrollmentSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" },
    name: "admin_campaign_sequence_enrollment_one_active_per_user"
  }
);
adminCampaignSequenceEnrollmentSchema.index(
  { status: 1, nextStepAt: 1, expiresAt: 1 },
  { name: "admin_campaign_sequence_enrollment_due" }
);

export const AdminCampaignSequenceEnrollment =
  mongoose.models.AdminCampaignSequenceEnrollment ||
  mongoose.model("AdminCampaignSequenceEnrollment", adminCampaignSequenceEnrollmentSchema);
export default AdminCampaignSequenceEnrollment;
