import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import Category from "../models/Category.js";
import City from "../models/City.js";
import Governorate from "../models/Governorate.js";
import StoreProfile from "../models/StoreProfile.js";
import User from "../models/User.js";
import { isWithinAdministrativeCampaignSchedule } from "../utils/adminCampaignSchedule.js";
import {
  evaluateAdministrativeCampaignRules,
  getAdministrativeCampaignRuleReferences
} from "../utils/adminCampaignTargeting.js";

function objectIdString(value) {
  return value ? String(value).toLowerCase() : null;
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
  if (!["published", "scheduled"].includes(campaign.status)) {
    return { eligible: false, reason: "inactive_campaign" };
  }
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
  if (!isWithinAdministrativeCampaignSchedule({
    schedule: revision.schedule,
    campaignTimezone: campaign.timezone,
    now
  })) {
    return { eligible: false, reason: "outside_schedule" };
  }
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
  if (revision.targeting?.rules
    && !evaluateAdministrativeCampaignRules(revision.targeting.rules, { ...context, now })) {
    return { eligible: false, reason: "targeting_rules_mismatch" };
  }
  return { eligible: true, reason: null };
}

async function loadRequestContext({
  authenticated,
  userId,
  categoryId,
  cityId,
  governorateId,
  placement,
  platform,
  os,
  appVersion,
  subjectHash,
  now
}) {
  let user = null;
  let stores = [];
  if (authenticated) {
    if (!mongoose.isObjectIdOrHexString(userId)) throw new Error("Authenticated campaign user is invalid");
    user = await User.findOne({
      _id: userId,
      isDisabled: { $ne: true },
      isDeleted: { $ne: true }
    })
      .select("_id role createdAt lastSeen isVerifiedSeller verificationStatus")
      .lean();
    if (!user) throw new Error("Authenticated campaign user is unavailable");
    stores = await StoreProfile.find({ userId: user._id, status: "active" })
      .select("storeType")
      .lean();
  }

  let validCategoryId = null;
  if (categoryId) {
    const category = await Category.findOne({ _id: categoryId, status: "active" }).select("_id").lean();
    if (!category) throw new Error("Invalid or inactive category");
    validCategoryId = category._id;
  }

  let validGovernorateId = null;
  if (governorateId) {
    const governorate = await Governorate.findOne({ _id: governorateId, isActive: true }).select("_id").lean();
    if (!governorate) throw new Error("Invalid or inactive governorate");
    validGovernorateId = governorate._id;
  }
  let validCityId = null;
  if (cityId) {
    const city = await City.findOne({ _id: cityId, isActive: true }).select("_id governorateId").lean();
    if (!city) throw new Error("Invalid or inactive city");
    if (validGovernorateId && objectIdString(validGovernorateId) !== objectIdString(city.governorateId)) {
      throw new Error("City does not belong to the selected governorate");
    }
    validCityId = city._id;
    validGovernorateId = city.governorateId;
  }

  return {
    authenticated: Boolean(user),
    user,
    storeTypes: stores.map(({ storeType }) => storeType),
    categoryId: validCategoryId,
    cityId: validCityId,
    governorateId: validGovernorateId,
    placementKey: placement.key,
    surface: placement.surface,
    platform,
    os: os || null,
    appVersion,
    subjectHash,
    now
  };
}

export async function findEligibleAdministrativeCampaigns({
  placementKey,
  platform,
  authenticated,
  userId = null,
  categoryId = null,
  cityId = null,
  governorateId = null,
  os = null,
  appVersion = null,
  subjectHash,
  now = new Date(),
  limit = 200
}) {
  if (!mongoose.isObjectIdOrHexString(categoryId) && categoryId !== null) {
    throw new Error("Invalid category ID");
  }
  if (!mongoose.isObjectIdOrHexString(cityId) && cityId !== null) {
    throw new Error("Invalid city ID");
  }
  if (!mongoose.isObjectIdOrHexString(governorateId) && governorateId !== null) {
    throw new Error("Invalid governorate ID");
  }
  if (!["web", "native"].includes(platform)) throw new Error("Invalid platform");
  if (typeof authenticated !== "boolean") throw new Error("Authenticated context is required");

  const placement = await AdminCampaignPlacement.findOne({ key: placementKey, enabled: true }).lean();
  if (!placement) return { placement: null, campaigns: [] };
  const context = await loadRequestContext({
    authenticated,
    userId,
    categoryId,
    cityId,
    governorateId,
    placement,
    platform,
    os,
    appVersion,
    subjectHash,
    now
  });
  const maxResults = Math.min(Math.max(Number(limit) || 1, 1), 1_000);
  const cursor = AdminCampaign.aggregate([
    {
      $match: {
        status: { $in: ["published", "scheduled"] },
        emergencyStopped: false,
        startAt: { $lte: now },
        endAt: { $gt: now },
        currentRevisionId: { $ne: null }
      }
    },
    { $sort: { priority: -1, createdAt: 1, _id: 1 } },
    {
      $lookup: {
        from: AdminCampaignRevision.collection.name,
        let: { campaignId: "$_id", revisionId: "$currentRevisionId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$_id", "$$revisionId"] },
                  { $eq: ["$campaignId", "$$campaignId"] },
                  { $ne: ["$publishedAt", null] },
                  { $in: [placementKey, "$placements"] }
                ]
              }
            }
          },
          { $limit: 1 }
        ],
        as: "revision"
      }
    },
    { $unwind: "$revision" },
    { $limit: 1_000 }
  ]).cursor({ batchSize: 100 });
  const candidates = [];
  try {
    for await (const candidate of cursor) {
      const { revision, ...campaign } = candidate;
      candidates.push({ campaign, revision, placement });
    }
  } finally {
    await cursor.close();
  }

  const references = candidates.reduce((all, { revision }) => {
    const next = getAdministrativeCampaignRuleReferences(revision.targeting?.rules);
    for (const id of next.campaignIds) all.add(id);
    return all;
  }, new Set());
  const events = references.size > 0 && subjectHash
    ? await AdminCampaignEvent.find({
      subjectHash,
      campaignId: { $in: [...references] },
      eventType: { $in: ["impression", "click"] }
    })
      .select("campaignId eventType")
      .lean()
    : [];
  context.seenCampaignIds = new Set(
    events.filter(({ eventType }) => eventType === "impression").map(({ campaignId: id }) => objectIdString(id))
  );
  context.clickedCampaignIds = new Set(
    events.filter(({ eventType }) => eventType === "click").map(({ campaignId: id }) => objectIdString(id))
  );

  return {
    placement,
    campaigns: candidates.filter(({ campaign, revision }) =>
      evaluateAdministrativeCampaignEligibility({ campaign, revision, placement, context, now }).eligible
    ).slice(0, maxResults)
  };
}
