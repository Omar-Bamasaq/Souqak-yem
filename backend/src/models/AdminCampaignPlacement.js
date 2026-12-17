import mongoose from "mongoose";
import {
  ADMIN_CAMPAIGN_PLACEMENT_TYPES,
  ADMIN_CAMPAIGN_TYPES
} from "../config/adminCampaigns.js";
import { isCampaignKey } from "../utils/adminCampaignValidation.js";

const adminCampaignPlacementSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      validate: { validator: isCampaignKey, message: "Invalid placement key" }
    },
    channel: { type: String, enum: ["web", "native", "both"], required: true },
    surface: {
      type: String,
      enum: ["home", "category", "search", "service", "global", "app", "web", "push"],
      required: true
    },
    client: { type: String, enum: ["web", "native", "both"], required: true },
    layout: {
      type: String,
      enum: ["hero", "carousel", "card", "feed", "top", "notice", "modal", "fullscreen"],
      required: true
    },
    allowedTypes: {
      type: [{ type: String, enum: ADMIN_CAMPAIGN_PLACEMENT_TYPES }],
      required: true,
      validate: {
        validator: (values) => Array.isArray(values) && values.length > 0
          && values.length <= 8 && new Set(values).size === values.length,
        message: "Placement allowedTypes must be unique"
      }
    },
    maxPerPage: { type: Number, min: 1, max: 10, default: 1, validate: Number.isInteger },
    popupPolicy: { type: String, enum: ["allow", "single", "blocked"], default: "blocked" },
    priorityRule: {
      type: String,
      enum: ["priority_then_created", "priority_then_revision"],
      default: "priority_then_created"
    },
    enabled: { type: Boolean, default: true },
    version: { type: Number, min: 1, default: 1, validate: Number.isInteger }
  },
  { timestamps: true }
);

adminCampaignPlacementSchema.pre("validate", function () {
  const invalid = this.allowedTypes.some((type) => !ADMIN_CAMPAIGN_TYPES.includes(type));
  if (invalid) this.invalidate("allowedTypes", "Placement contains an unsupported campaign type");
});

adminCampaignPlacementSchema.index({ key: 1 }, { unique: true, name: "admin_campaign_placement_key_unique" });
adminCampaignPlacementSchema.index(
  { channel: 1, surface: 1, enabled: 1 },
  { name: "admin_campaign_placement_channel_surface" }
);

export const AdminCampaignPlacement =
  mongoose.models.AdminCampaignPlacement ||
  mongoose.model("AdminCampaignPlacement", adminCampaignPlacementSchema);
export default AdminCampaignPlacement;
