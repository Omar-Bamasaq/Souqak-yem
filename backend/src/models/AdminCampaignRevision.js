import mongoose from "mongoose";
import {
  ADMIN_CAMPAIGN_ILLUSTRATIONS,
  ADMIN_CAMPAIGN_TYPES
} from "../config/adminCampaigns.js";
import { isCampaignKey, isSafeCampaignText, isSafeCampaignUrl } from "../utils/adminCampaignValidation.js";

const linkSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      validate: { validator: isSafeCampaignText, message: "Unsafe link label" }
    },
    url: {
      type: String,
      required: true,
      maxlength: 2_048,
      validate: { validator: isSafeCampaignUrl, message: "Unsafe campaign URL" }
    },
    kind: { type: String, enum: ["internal", "external"], required: true }
  },
  { _id: false }
);

const gradientSchema = new mongoose.Schema(
  {
    start: { type: String, match: /^#[0-9a-fA-F]{6}$/ },
    middle: { type: String, match: /^#[0-9a-fA-F]{6}$/ },
    end: { type: String, match: /^#[0-9a-fA-F]{6}$/ }
  },
  { _id: false }
);

const adminCampaignRevisionSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminCampaign",
      required: true,
      immutable: true,
      index: true
    },
    version: { type: Number, min: 1, required: true, immutable: true, validate: Number.isInteger },
    content: {
      title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 160,
        validate: { validator: isSafeCampaignText, message: "Unsafe campaign title" }
      },
      description: {
        type: String,
        default: "",
        trim: true,
        maxlength: 1_000,
        validate: { validator: isSafeCampaignText, message: "Unsafe campaign description" }
      },
      icon: { type: String, default: null, maxlength: 128 },
      eyebrow: {
        type: String,
        default: "",
        trim: true,
        maxlength: 100,
        validate: { validator: isSafeCampaignText, message: "Unsafe campaign eyebrow" }
      },
      detailHeading: {
        type: String,
        default: "",
        trim: true,
        maxlength: 160,
        validate: { validator: isSafeCampaignText, message: "Unsafe campaign detail heading" }
      },
      detailPoints: {
        type: [{
          type: String,
          trim: true,
          maxlength: 1_000,
          validate: { validator: isSafeCampaignText, message: "Unsafe campaign detail point" }
        }],
        default: [],
        validate: {
          validator: (values) => values.length <= 3,
          message: "Campaign detail points are limited to three"
        }
      },
      illustration: {
        type: String,
        enum: [...ADMIN_CAMPAIGN_ILLUSTRATIONS, null],
        default: null
      },
      imageMediaId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "AdminCampaignMedia",
        default: null
      }
    },
    design: {
      theme: { type: String, enum: ["light", "dark", "adaptive"], default: "adaptive" },
      backgroundColor: { type: String, default: null, maxlength: 24 },
      textColor: { type: String, default: null, maxlength: 24 },
      accentColor: { type: String, default: null, maxlength: 24 },
      gradient: { type: gradientSchema, default: undefined },
      layout: { type: String, enum: ["standard", "compact", "hero", "modal", "notice", "service_promo", "partner"], default: "standard" },
      textAlign: { type: String, enum: ["right", "center", "left"], default: "right" },
      imageFit: { type: String, enum: ["cover", "contain"], default: "cover" },
      imagePosition: { type: String, enum: ["right", "center", "left", "top", "bottom"], default: "center" }
    },
    cta: {
      label: {
        type: String,
        default: "",
        trim: true,
        maxlength: 100,
        validate: { validator: isSafeCampaignText, message: "Unsafe CTA label" }
      },
      url: {
        type: String,
        default: null,
        maxlength: 2_048,
        validate: {
          validator: (value) => value === null || value === "" || isSafeCampaignUrl(value),
          message: "Unsafe CTA URL"
        }
      },
      kind: { type: String, enum: ["internal", "external"], default: "internal" }
    },
    links: { type: [linkSchema], default: [] },
    mediaIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignMedia" }],
    placements: {
      type: [{ type: String, validate: { validator: isCampaignKey, message: "Invalid placement key" } }],
      required: true,
      validate: {
        validator: (values) => Array.isArray(values) && values.length > 0 && values.length <= 20
          && new Set(values).size === values.length,
        message: "A revision requires unique placements"
      }
    },
    targeting: {
      audience: { type: String, enum: ["all", "guest", "authenticated"], default: "all" },
      categoryIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        validate: { validator: (value) => mongoose.isObjectIdOrHexString(value), message: "Invalid category" }
      }],
      platforms: {
        type: [{ type: String, enum: ["web", "native"] }],
        default: ["web", "native"],
        validate: {
          validator: (values) => Array.isArray(values) && values.length > 0 && new Set(values).size === values.length,
          message: "Platforms must be unique"
        }
      }
    },
    frequency: {
      mode: { type: String, enum: ["always"], default: "always" }
    },
    schedule: {
      mode: { type: String, enum: ["campaign_window"], default: "campaign_window" },
      timezone: { type: String, default: null, maxlength: 64 }
    },
    campaignType: { type: String, enum: ADMIN_CAMPAIGN_TYPES, required: true },
    experimentId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignExperiment", default: null },
    sequenceId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminCampaignSequence", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    changeSummary: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1_000,
      validate: { validator: isSafeCampaignText, message: "Unsafe change summary" }
    },
    publishedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

adminCampaignRevisionSchema.pre("validate", function () {
  if (this.isNew && this.publishedAt) {
    this.invalidate("publishedAt", "Revisions must be published through the campaign revision service");
  }
  for (const link of this.links || []) {
    const internal = link.kind === "internal" && link.url.startsWith("/");
    const external = link.kind === "external" && /^https?:\/\//i.test(link.url);
    if (!internal && !external) {
      this.invalidate("links", "Link kind does not match its URL");
    }
  }
  if (this.cta.url) {
    const internal = this.cta.kind === "internal" && this.cta.url.startsWith("/");
    const external = this.cta.kind === "external" && /^https?:\/\//i.test(this.cta.url);
    if (!internal && !external) this.invalidate("cta.url", "CTA kind does not match its URL");
  }
  if (this.design?.layout === "service_promo"
    && !["start", "middle", "end"].every((key) => /^#[0-9a-fA-F]{6}$/.test(this.design.gradient?.[key] || ""))) {
    this.invalidate("design.gradient", "Service promo layouts require a complete safe gradient");
  }
});

adminCampaignRevisionSchema.index(
  { campaignId: 1, version: 1 },
  { unique: true, name: "admin_campaign_revision_version_unique" }
);
adminCampaignRevisionSchema.index({ publishedAt: -1 }, { name: "admin_campaign_revision_published" });

async function rejectPublishedRevisionMutation(document) {
  if (document.isNew) return;
  const previous = await mongoose.models.AdminCampaignRevision
    .findOne({ _id: document._id })
    .select("publishedAt")
    .lean();
  if (previous?.publishedAt) {
    throw new Error("Published administrative campaign revisions are immutable.");
  }
}

adminCampaignRevisionSchema.pre("save", rejectPublishedRevisionMutation);

export const AdminCampaignRevision =
  mongoose.models.AdminCampaignRevision ||
  mongoose.model("AdminCampaignRevision", adminCampaignRevisionSchema);
export default AdminCampaignRevision;
