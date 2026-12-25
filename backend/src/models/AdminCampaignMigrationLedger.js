import mongoose from "mongoose";

const adminCampaignMigrationLedgerSchema = new mongoose.Schema(
  {
    migrationKey: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      maxlength: 120
    },
    migrationVersion: { type: Number, min: 1, required: true, validate: Number.isInteger },
    sourcePaths: {
      type: [{ type: String, trim: true, maxlength: 300 }],
      required: true,
      validate: { validator: (values) => values.length > 0, message: "Migration source paths are required" }
    },
    sourceHash: {
      type: String,
      required: true,
      lowercase: true,
      match: /^[a-f0-9]{64}$/
    },
    campaignKey: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      maxlength: 120
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true
    },
    revisionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    revisionHash: { type: String, default: null, match: /^[a-f0-9]{64}$/ },
    mediaIds: { type: [{ type: mongoose.Schema.Types.ObjectId }], default: [] },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending"
    },
    leaseUntil: { type: Date, default: null },
    lastError: { type: String, default: "", maxlength: 500 },
    completedAt: { type: Date, default: null },
    rolledBackAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignMigrationLedgerSchema.index(
  { migrationKey: 1 },
  { unique: true, name: "admin_campaign_migration_key_unique" }
);
adminCampaignMigrationLedgerSchema.index(
  { campaignKey: 1 },
  { unique: true, name: "admin_campaign_migration_campaign_unique" }
);
adminCampaignMigrationLedgerSchema.index(
  { status: 1, leaseUntil: 1 },
  { name: "admin_campaign_migration_lease" }
);

export const AdminCampaignMigrationLedger =
  mongoose.models.AdminCampaignMigrationLedger
  || mongoose.model("AdminCampaignMigrationLedger", adminCampaignMigrationLedgerSchema);

export default AdminCampaignMigrationLedger;
