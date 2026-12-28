import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import AdminCampaignExperiment from "../models/AdminCampaignExperiment.js";
import AdminCampaignExperimentRevision from "../models/AdminCampaignExperimentRevision.js";
import AdminCampaignSequence from "../models/AdminCampaignSequence.js";
import AdminCampaignSequenceEnrollment from "../models/AdminCampaignSequenceEnrollment.js";
import AdminCampaignSequenceRevision from "../models/AdminCampaignSequenceRevision.js";
import Category from "../models/Category.js";
import City from "../models/City.js";
import Governorate from "../models/Governorate.js";
import StoreProfile from "../models/StoreProfile.js";
import User from "../models/User.js";
import { isWithinAdministrativeCampaignSchedule } from "../utils/adminCampaignSchedule.js";
import { ensureAdministrativeCampaignExperimentAssignments } from "./adminCampaignExperiments.js";
import { evaluateAdministrativeCampaignSequenceStep } from "./adminCampaignSequences.js";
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
  const isCurrentRevision = objectIdString(campaign.currentRevisionId) === objectIdString(revision._id);
  const isExperimentRevision = context.experimentRevisionIds?.some(
    (id) => objectIdString(id) === objectIdString(revision._id)
  ) && context.experimentRevisionIds.some(
    (id) => objectIdString(id) === objectIdString(campaign.currentRevisionId)
  );
  if (!campaign.currentRevisionId || (!isCurrentRevision && !isExperimentRevision)) {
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

export async function evaluateAdministrativeCampaignUserEligibility({
  campaign,
  revision,
  placement,
  userId,
  subjectHash,
  platform = "web",
  os = null,
  appVersion = null,
  now = new Date()
}) {
  const context = await loadRequestContext({
    authenticated: true,
    userId,
    categoryId: null,
    cityId: null,
    governorateId: null,
    placement,
    platform,
    os,
    appVersion,
    subjectHash,
    now
  });
  const references = getAdministrativeCampaignRuleReferences(revision.targeting?.rules);
  const events = references.campaignIds.size > 0
    ? await AdminCampaignEvent.find({
      subjectHash,
      campaignId: { $in: [...references.campaignIds] },
      eventType: { $in: ["impression", "click", "push_click"] }
    }).select("campaignId eventType").lean()
    : [];
  context.seenCampaignIds = new Set(
    events.filter(({ eventType }) => eventType === "impression").map(({ campaignId: id }) => objectIdString(id))
  );
  context.clickedCampaignIds = new Set(
    events.filter(({ eventType }) => ["click", "push_click"].includes(eventType)).map(({ campaignId: id }) => objectIdString(id))
  );
  return evaluateAdministrativeCampaignEligibility({ campaign, revision, placement, context, now });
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
      .select("_id role createdAt lastSeen isVerifiedSeller verificationStatus isEmailVerified verified verifiedAt")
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
    events.filter(({ eventType }) => ["click", "push_click"].includes(eventType)).map(({ campaignId: id }) => objectIdString(id))
  );

  const eligibleCampaigns = [];
  const currentCandidates = candidates.filter(({ campaign, revision }) =>
    evaluateAdministrativeCampaignEligibility({ campaign, revision, placement, context, now }).eligible
  );
  const activeExperiments = currentCandidates.length > 0
    ? await AdminCampaignExperiment.find({
      campaignId: { $in: currentCandidates.map(({ campaign }) => campaign._id) },
      status: "active"
    }).lean()
    : [];
  const experimentRevisions = activeExperiments.length > 0
    ? await AdminCampaignExperimentRevision.find({
      _id: { $in: activeExperiments.map(({ currentRevisionId }) => currentRevisionId).filter(Boolean) }
    }).lean()
    : [];
  const experimentRevisionById = new Map(experimentRevisions.map((revision) => [objectIdString(revision._id), revision]));
  const experimentByCampaign = new Map(activeExperiments.map((experiment) => [objectIdString(experiment.campaignId), experiment]));
  const assignmentPairs = activeExperiments
    .map((experiment) => ({
      experiment,
      experimentRevision: experimentRevisionById.get(objectIdString(experiment.currentRevisionId))
    }))
    .filter(({ experimentRevision }) => Boolean(experimentRevision));
  const assignments = assignmentPairs.length > 0
    ? await ensureAdministrativeCampaignExperimentAssignments({ pairs: assignmentPairs, subjectHash, now })
    : [];
  const assignmentByExperiment = new Map(assignments.map((assignment) => [objectIdString(assignment.experimentId), assignment]));
  const variantRevisions = assignments.length > 0
    ? await AdminCampaignRevision.find({
      _id: { $in: assignments.map(({ campaignRevisionId }) => campaignRevisionId) },
      publishedAt: { $ne: null }
    }).lean()
    : [];
  const variantRevisionById = new Map(variantRevisions.map((revision) => [objectIdString(revision._id), revision]));
  const sequenceIds = [...new Set(currentCandidates
    .map(({ revision }) => revision.sequenceId)
    .filter(Boolean)
    .map(objectIdString))];
  const activeSequences = authenticated && sequenceIds.length > 0
    ? await AdminCampaignSequence.find({ _id: { $in: sequenceIds }, status: "active" }).lean()
    : [];
  const sequenceRevisions = activeSequences.length > 0
    ? await AdminCampaignSequenceRevision.find({
      _id: { $in: activeSequences.map(({ currentRevisionId }) => currentRevisionId).filter(Boolean) }
    }).lean()
    : [];
  const activeEnrollments = authenticated && sequenceIds.length > 0
    ? await AdminCampaignSequenceEnrollment.find({
      userId,
      sequenceId: { $in: sequenceIds },
      status: "active",
      expiresAt: { $gt: now }
    }).lean()
    : [];
  const sequenceById = new Map(activeSequences.map((sequence) => [objectIdString(sequence._id), sequence]));
  const sequenceRevisionById = new Map(sequenceRevisions.map((revision) => [objectIdString(revision._id), revision]));
  const sequenceRevisionBySequence = new Map(activeSequences.map((sequence) => [
    objectIdString(sequence._id),
    sequenceRevisionById.get(objectIdString(sequence.currentRevisionId))
  ]));
  const enrollmentBySequence = new Map(activeEnrollments.map((enrollment) => [
    objectIdString(enrollment.sequenceId),
    enrollment
  ]));

  for (const candidate of currentCandidates) {
    if (candidate.revision.sequenceId) {
      if (experimentByCampaign.has(objectIdString(candidate.campaign._id))) continue;
      const sequenceId = objectIdString(candidate.revision.sequenceId);
      const sequence = sequenceById.get(sequenceId);
      const sequenceRevision = sequenceRevisionBySequence.get(sequenceId);
      const enrollment = enrollmentBySequence.get(sequenceId);
      if (!sequence || !sequenceRevision || !enrollment) continue;
      if (enrollment.pendingReservationId
        && enrollment.pendingReservationExpiresAt > now) continue;
      if (enrollment.pendingReservationId) {
        await AdminCampaignSequenceEnrollment.updateOne(
          { _id: enrollment._id, pendingReservationId: enrollment.pendingReservationId, pendingReservationExpiresAt: { $lte: now } },
          { $set: { pendingReservationId: null, pendingReservationExpiresAt: null } }
        );
      }
      const step = await evaluateAdministrativeCampaignSequenceStep({
        enrollment,
        sequenceRevision,
        user: context.user,
        storeTypes: context.storeTypes,
        now
      });
      if (!step
        || String(step.campaignId) !== String(candidate.campaign._id)
        || String(step.campaignRevisionId) !== String(candidate.revision._id)
        || step.placementKey !== placement.key) continue;
      eligibleCampaigns.push({
        ...candidate,
        sequence: {
          enrollmentId: enrollment._id,
          stepKey: step.key,
          stepIndex: enrollment.currentStepIndex
        }
      });
      continue;
    }
    const experiment = experimentByCampaign.get(objectIdString(candidate.campaign._id));
    if (!experiment) {
      eligibleCampaigns.push(candidate);
      continue;
    }
    if (experiment.endsAt && experiment.endsAt <= now) {
      eligibleCampaigns.push(candidate);
      continue;
    }
    const experimentRevision = experimentRevisionById.get(objectIdString(experiment.currentRevisionId));
    if (!experimentRevision
      || !experimentRevision.variants.some(({ revisionId }) => objectIdString(revisionId) === objectIdString(candidate.campaign.currentRevisionId))) {
      continue;
    }
    const assignment = assignmentByExperiment.get(objectIdString(experiment._id));
    const variantRevision = variantRevisionById.get(objectIdString(assignment?.campaignRevisionId));
    if (!assignment || !variantRevision || String(variantRevision.campaignId) !== String(candidate.campaign._id)) continue;
    const experimentContext = {
      ...context,
      experimentRevisionIds: experimentRevision.variants.map(({ revisionId }) => revisionId)
    };
    if (!evaluateAdministrativeCampaignEligibility({
      campaign: candidate.campaign,
      revision: variantRevision,
      placement,
      context: experimentContext,
      now
    }).eligible) continue;
    eligibleCampaigns.push({
      ...candidate,
      revision: variantRevision,
      experiment: {
        id: experiment._id,
        revisionId: experimentRevision._id,
        variantKey: assignment.variantKey
      }
    });
  }

  return {
    placement,
    campaigns: eligibleCampaigns.slice(0, maxResults)
  };
}
