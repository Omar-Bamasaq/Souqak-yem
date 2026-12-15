import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";

function objectIdString(value) {
  return value ? String(value) : null;
}

function supportedByPlacement(placement, platform) {
  return placement.client === "both" || placement.client === platform;
}

export function evaluateAdministrativeCampaignEligibility({
  campaign,
  revision,
  placement,
  context,
  now = new Date()
}) {
  if (!campaign || !revision || !placement || !context) {
    return { eligible: false, reason: "invalid_context" };
  }
  if (!["web", "native"].includes(context.platform)) {
    return { eligible: false, reason: "unsupported_platform" };
  }
  if (context.categoryId !== undefined && context.categoryId !== null
    && !mongoose.isObjectIdOrHexString(context.categoryId)) {
    return { eligible: false, reason: "invalid_category" };
  }
  if (campaign.status !== "published") return { eligible: false, reason: "inactive_campaign" };
  if (campaign.emergencyStopped) return { eligible: false, reason: "emergency_stopped" };
  if (!campaign.currentRevisionId || objectIdString(campaign.currentRevisionId) !== objectIdString(revision._id)) {
    return { eligible: false, reason: "published_revision_mismatch" };
  }
  if (!revision.publishedAt) return { eligible: false, reason: "revision_not_published" };
  if (revision.campaignId && objectIdString(revision.campaignId) !== objectIdString(campaign._id)) {
    return { eligible: false, reason: "revision_campaign_mismatch" };
  }
  if (campaign.type !== revision.campaignType) return { eligible: false, reason: "campaign_type_mismatch" };
  if (now < campaign.startAt || now >= campaign.endAt) return { eligible: false, reason: "outside_schedule" };
  if (!placement.enabled) return { eligible: false, reason: "placement_disabled" };
  if (!placement.allowedTypes.includes(campaign.type)) return { eligible: false, reason: "placement_type_mismatch" };
  if (!revision.placements.includes(placement.key)) return { eligible: false, reason: "placement_not_in_revision" };
  if (!supportedByPlacement(placement, context.platform)) return { eligible: false, reason: "platform_mismatch" };
  if (!revision.targeting?.platforms?.includes(context.platform)) {
    return { eligible: false, reason: "target_platform_mismatch" };
  }

  const audience = revision.targeting?.audience || "all";
  if (audience === "guest" && context.authenticated !== false) {
    return { eligible: false, reason: "audience_mismatch" };
  }
  if (audience === "authenticated" && context.authenticated !== true) {
    return { eligible: false, reason: "audience_mismatch" };
  }

  const categoryIds = revision.targeting?.categoryIds || [];
  if (categoryIds.length > 0
    && (!context.categoryId || !categoryIds.some((id) => objectIdString(id) === objectIdString(context.categoryId)))) {
    return { eligible: false, reason: "category_mismatch" };
  }

  if (revision.targeting?.rules && Object.keys(revision.targeting.rules).length > 0) {
    return { eligible: false, reason: "unsupported_targeting" };
  }
  if (revision.frequency?.mode && revision.frequency.mode !== "always") {
    return { eligible: false, reason: "unsupported_frequency" };
  }

  return { eligible: true, reason: null };
}

export async function findEligibleAdministrativeCampaigns({
  placementKey,
  platform,
  authenticated,
  categoryId = null,
  now = new Date(),
  limit = 10
}) {
  if (!mongoose.isObjectIdOrHexString(categoryId) && categoryId !== null) {
    throw new Error("Invalid category ID");
  }
  if (!["web", "native"].includes(platform)) throw new Error("Invalid platform");
  if (typeof authenticated !== "boolean") throw new Error("Authenticated context is required");

  const placement = await AdminCampaignPlacement.findOne({ key: placementKey, enabled: true }).lean();
  if (!placement) return [];
  const campaigns = await AdminCampaign.find({
    status: "published",
    emergencyStopped: false,
    startAt: { $lte: now },
    endAt: { $gt: now },
    currentRevisionId: { $ne: null }
  })
    .sort({ priority: -1, createdAt: 1, _id: 1 })
    .limit(Math.min(Math.max(Number(limit) || 1, 1), 100))
    .lean();

  const eligible = [];
  for (const campaign of campaigns) {
    const revision = await AdminCampaignRevision.findOne({
      _id: campaign.currentRevisionId,
      campaignId: campaign._id,
      publishedAt: { $ne: null }
    }).lean();
    const result = evaluateAdministrativeCampaignEligibility({
      campaign,
      revision,
      placement,
      context: { platform, authenticated, categoryId },
      now
    });
    if (result.eligible) eligible.push({ campaign, revision, placement });
  }
  return eligible;
}
