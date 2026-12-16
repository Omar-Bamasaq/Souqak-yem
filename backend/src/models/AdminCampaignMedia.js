import mongoose from "mongoose";

const adminCampaignMediaSchema = new mongoose.Schema(
  {
    storageKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 512,
      immutable: true,
      validate: {
        validator: (value) => /^campaign-media\/[A-Za-z0-9/_-]+\.[A-Za-z0-9]+$/.test(value),
        message: "Invalid campaign media storage key"
      }
    },
    variants: {
      original: { type: String, required: true, maxlength: 512 },
      small: { type: String, default: null, maxlength: 512 },
      medium: { type: String, default: null, maxlength: 512 },
      large: { type: String, default: null, maxlength: 512 }
    },
    mimeType: {
      type: String,
      enum: ["image/jpeg", "image/png", "image/webp", "image/gif"],
      required: true
    },
    bytes: { type: Number, min: 1, max: 20 * 1024 * 1024, required: true, validate: Number.isInteger },
    width: { type: Number, min: 1, max: 10_000, required: true, validate: Number.isInteger },
    height: { type: Number, min: 1, max: 10_000, required: true, validate: Number.isInteger },
    checksum: {
      type: String,
      required: true,
      lowercase: true,
      validate: { validator: (value) => /^[a-f0-9]{64}$/.test(value), message: "Invalid media checksum" }
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: "", trim: true, maxlength: 1_000 },
    altText: { type: String, default: "", trim: true, maxlength: 300 },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
      default: [],
      validate: {
        validator: (values) => values.length <= 20 && new Set(values).size === values.length,
        message: "Media tags must be unique"
      }
    },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    status: { type: String, enum: ["draft", "ready", "archived"], default: "draft" },
    usage: {
      type: [{
        campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaign", required: true },
        revisionId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignRevision", required: true }
      }],
      default: []
    }
  },
  { timestamps: true }
);

adminCampaignMediaSchema.index({ storageKey: 1 }, { unique: true, name: "admin_campaign_media_storage_unique" });
adminCampaignMediaSchema.index({ checksum: 1 }, { name: "admin_campaign_media_checksum" });
adminCampaignMediaSchema.index({ ownerId: 1, createdAt: -1 }, { name: "admin_campaign_media_owner" });
adminCampaignMediaSchema.index({ status: 1 }, { name: "admin_campaign_media_status" });
adminCampaignMediaSchema.index({ name: "text", description: "text", tags: "text" }, { default_language: "none" });

export const AdminCampaignMedia =
  mongoose.models.AdminCampaignMedia ||
  mongoose.model("AdminCampaignMedia", adminCampaignMediaSchema);
export default AdminCampaignMedia;
