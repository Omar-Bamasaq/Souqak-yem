import mongoose from "mongoose";
import { isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignDeliveryReservationSchema = new mongoose.Schema(
  {
    reservationId: { type: String, required: true, immutable: true, maxlength: 64 },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true, immutable: true },
    revisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignRevision", required: true, immutable: true },
    placementKey: { type: String, required: true, immutable: true, maxlength: 64 },
    subjectType: { type: String, enum: ["user", "visitor"], required: true, immutable: true },
    subjectKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject key must be a SHA-256 hash" }
    },
    sessionKey: {
      type: String,
      default: null,
      immutable: true,
      validate: { validator: (value) => value === null || isCampaignSubjectHash(value), message: "Session key must be a SHA-256 hash" }
    },
    pageViewKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Page view key must be a SHA-256 hash" }
    },
    experimentId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignExperiment", default: null, immutable: true },
    experimentRevisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignExperimentRevision", default: null, immutable: true },
    experimentVariant: { type: String, default: null, maxlength: 32, immutable: true },
    sequenceEnrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignSequenceEnrollment", default: null, immutable: true },
    sequenceStepKey: { type: String, default: null, maxlength: 64, immutable: true },
    frequencyStateKey: { type: String, default: null, immutable: true, maxlength: 128 },
    attentionStateKeys: { type: [String], default: [], immutable: true, maxlength: 3 },
    appVersion: { type: String, default: null, maxlength: 64, immutable: true },
    status: { type: String, enum: ["pending", "shown", "released", "expired"], default: "pending" },
    expiresAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true },
    shownAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignDeliveryReservationSchema.index(
  { reservationId: 1 },
  { unique: true, name: "admin_campaign_reservation_id_unique" }
);
adminCampaignDeliveryReservationSchema.index(
  { campaignId: 1, subjectKey: 1, pageViewKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
    name: "admin_campaign_reservation_pending_page_unique"
  }
);
adminCampaignDeliveryReservationSchema.index(
  { subjectKey: 1, expiresAt: 1, status: 1 },
  { name: "admin_campaign_reservation_subject_expiry" }
);
adminCampaignDeliveryReservationSchema.index(
  { cleanupAt: 1 },
  { expireAfterSeconds: 0, name: "admin_campaign_reservation_ttl" }
);

export const AdminCampaignDeliveryReservation =
  mongoose.models.AdminCampaignDeliveryReservation ||
  mongoose.model("AdminCampaignDeliveryReservation", adminCampaignDeliveryReservationSchema);
export default AdminCampaignDeliveryReservation;
