import mongoose from "mongoose";
import { isCampaignKey, isCampaignSubjectHash } from "../utils/adminCampaignValidation.js";

const adminCampaignEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      immutable: true,
      maxlength: 128,
      validate: { validator: (value) => /^[A-Za-z0-9_-]+$/.test(value), message: "Invalid event ID" }
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true
    },
    revisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaignRevision",
      required: true,
      immutable: true
    },
    placementKey: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignKey, message: "Invalid placement key" }
    },
    eventType: {
      type: String,
      enum: ["impression", "unique_view", "click", "push_click", "close", "dismiss", "conversion", "error", "suppressed"],
      required: true,
      immutable: true
    },
    subjectHash: {
      type: String,
      required: true,
      immutable: true,
      validate: { validator: isCampaignSubjectHash, message: "Subject hash must be a SHA-256 hash" }
    },
    sessionHash: {
      type: String,
      default: null,
      immutable: true,
      validate: {
        validator: (value) => value === null || isCampaignSubjectHash(value),
        message: "Session hash must be a SHA-256 hash"
      }
    },
    platform: { type: String, enum: ["web", "native"], required: true, immutable: true },
    appVersion: { type: String, default: null, maxlength: 64, immutable: true },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
      immutable: true
    },
    cityId: { type: mongoose.Schema.Types.ObjectId, ref: "City", default: null, immutable: true },
    governorateId: { type: mongoose.Schema.Types.ObjectId, ref: "Governorate", default: null, immutable: true },
    conversionSource: { type: String, enum: ["phone_registration", "store_activation", "verification_approval", null], default: null, immutable: true },
    conversionSourceId: { type: mongoose.Schema.Types.ObjectId, default: null, immutable: true },
    conversionKey: { type: String, default: null, maxlength: 256, immutable: true },
    experimentId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignExperiment", default: null, immutable: true },
    experimentRevisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignExperimentRevision", default: null, immutable: true },
    experimentVariant: { type: String, default: null, maxlength: 64, immutable: true },
    occurredAt: { type: Date, required: true, immutable: true },
    requestId: {
      type: String,
      default: null,
      maxlength: 128,
      immutable: true,
      validate: {
        validator: (value) => value === null || /^[A-Za-z0-9_-]+$/.test(value),
        message: "Invalid request ID"
      }
    },
    dedupeKey: { type: String, default: null, maxlength: 256, immutable: true }
  },
  { timestamps: false, versionKey: false }
);

adminCampaignEventSchema.index({ eventId: 1 }, { unique: true, name: "admin_campaign_event_id_unique" });
adminCampaignEventSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: "string" } },
    name: "admin_campaign_event_dedupe_unique"
  }
);
adminCampaignEventSchema.index(
  { campaignId: 1, eventType: 1, occurredAt: -1 },
  { name: "admin_campaign_event_campaign_type_time" }
);
adminCampaignEventSchema.index(
  { placementKey: 1, occurredAt: -1 },
  { name: "admin_campaign_event_placement_time" }
);
adminCampaignEventSchema.index(
  { subjectHash: 1, campaignId: 1, eventType: 1 },
  { name: "admin_campaign_event_subject_campaign_type" }
);
adminCampaignEventSchema.index(
  { subjectHash: 1, eventType: 1, occurredAt: -1 },
  { name: "admin_campaign_event_subject_type_time" }
);
adminCampaignEventSchema.index(
  { occurredAt: -1, eventType: 1, campaignId: 1 },
  { name: "admin_campaign_event_time_type_campaign" }
);
adminCampaignEventSchema.index(
  { platform: 1, occurredAt: -1, campaignId: 1, revisionId: 1 },
  { name: "admin_campaign_event_platform_time_revision" }
);
adminCampaignEventSchema.index(
  { experimentId: 1, experimentRevisionId: 1, experimentVariant: 1, eventType: 1, occurredAt: -1 },
  { name: "admin_campaign_event_experiment_metrics" }
);
adminCampaignEventSchema.index(
  { conversionKey: 1 },
  {
    unique: true,
    partialFilterExpression: { conversionKey: { $type: "string" } },
    name: "admin_campaign_event_conversion_key_unique"
  }
);

for (const operation of ["updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "findOneAndUpdate", "findOneAndDelete"]) {
  adminCampaignEventSchema.pre(operation, function rejectEventMutation() {
    throw new Error("Administrative campaign events are immutable.");
  });
}

export const AdminCampaignEvent =
  mongoose.models.AdminCampaignEvent ||
  mongoose.model("AdminCampaignEvent", adminCampaignEventSchema);
export default AdminCampaignEvent;
