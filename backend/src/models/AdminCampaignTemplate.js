import mongoose from "mongoose";
import { ADMIN_CAMPAIGN_TYPES } from "../config/adminCampaigns.js";
import { isCampaignKey, isSafeCampaignText, isSafeCampaignUrl } from "../utils/adminCampaignValidation.js";

const templateSnapshotSchema = new mongoose.Schema(
  {
    content: {
      title: { type: String, required: true, maxlength: 160, validate: isSafeCampaignText },
      description: { type: String, default: "", maxlength: 1_000, validate: isSafeCampaignText },
      icon: { type: String, default: null, maxlength: 128 },
      imageMediaId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignMedia", default: null }
    },
    design: {
      theme: { type: String, enum: ["light", "dark", "adaptive"], default: "adaptive" },
      backgroundColor: { type: String, default: null, maxlength: 24 },
      textColor: { type: String, default: null, maxlength: 24 },
      accentColor: { type: String, default: null, maxlength: 24 },
      layout: { type: String, enum: ["standard", "compact", "hero", "modal", "notice"], default: "standard" },
      textAlign: { type: String, enum: ["right", "center", "left"], default: "right" },
      imageFit: { type: String, enum: ["cover", "contain"], default: "cover" },
      imagePosition: { type: String, enum: ["right", "center", "left", "top", "bottom"], default: "center" }
    },
    cta: {
      label: { type: String, default: "", maxlength: 100, validate: isSafeCampaignText },
      url: {
        type: String,
        default: null,
        maxlength: 2_048,
        validate: { validator: (value) => value === null || value === "" || isSafeCampaignUrl(value) }
      },
      kind: { type: String, enum: ["internal", "external"], default: "internal" }
    },
    links: {
      type: [{
        label: { type: String, required: true, maxlength: 100, validate: isSafeCampaignText },
        url: { type: String, required: true, maxlength: 2_048, validate: isSafeCampaignUrl },
        kind: { type: String, enum: ["internal", "external"], required: true }
      }],
      default: []
    },
    placements: {
      type: [{ type: String, validate: isCampaignKey }],
      required: true,
      validate: {
        validator: (values) => Array.isArray(values) && values.length > 0 && values.length <= 20
          && new Set(values).size === values.length
      }
    },
    targeting: {
      audience: { type: String, enum: ["all", "guest", "authenticated"], default: "all" },
      categoryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
      platforms: {
        type: [{ type: String, enum: ["web", "native"] }],
        default: ["web", "native"],
        validate: {
          validator: (values) => values.length > 0 && new Set(values).size === values.length
        }
      }
    },
    frequency: { mode: { type: String, enum: ["always"], default: "always" } },
    schedule: { mode: { type: String, enum: ["campaign_window"], default: "campaign_window" } }
  },
  { _id: false }
);

const adminCampaignTemplateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      validate: isCampaignKey
    },
    name: { type: String, required: true, trim: true, maxlength: 160, validate: isSafeCampaignText },
    description: { type: String, default: "", trim: true, maxlength: 1_000, validate: isSafeCampaignText },
    type: { type: String, enum: ADMIN_CAMPAIGN_TYPES, required: true },
    category: {
      type: String,
      enum: ["update", "feature", "welcome", "popup", "banner", "category", "feed", "service", "notice", "maintenance", "seasonal", "fullscreen"],
      required: true
    },
    isSystem: { type: Boolean, default: false, immutable: true },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    snapshot: { type: templateSnapshotSchema, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

adminCampaignTemplateSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_template_key_unique" });
adminCampaignTemplateSchema.index({ type: 1, category: 1, status: 1 }, { name: "admin_campaign_template_filters" });
adminCampaignTemplateSchema.index({ name: "text", description: "text" }, { default_language: "none" });

export const AdminCampaignTemplate =
  mongoose.models.AdminCampaignTemplate ||
  mongoose.model("AdminCampaignTemplate", adminCampaignTemplateSchema);
export default AdminCampaignTemplate;
