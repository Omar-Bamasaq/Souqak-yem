import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import { createAdministrativeCampaignRevision } from "./adminCampaignRevisions.js";

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertObjectId(value, name) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${name}`);
}

export async function createAdministrativeCampaignDraft({ actorId, input, campaignId = null }) {
  assertObjectId(actorId, "actor ID");
  if (campaignId) assertObjectId(campaignId, "campaign ID");
  return AdminCampaign.create({
    ...(campaignId ? { _id: campaignId } : {}),
    key: input.key,
    name: input.name,
    type: input.type,
    priority: input.priority,
    startAt: input.startAt,
    endAt: input.endAt,
    timezone: input.timezone,
    ownerId: input.ownerId || actorId,
    createdBy: actorId,
    updatedBy: actorId
  });
}

export async function listAdministrativeCampaigns({
  page = 1,
  limit = 20,
  q,
  status,
  type,
  sort = "updatedAt"
}) {
  const filter = {};
  if (q) filter.$or = [
    { key: { $regex: escapeRegex(q), $options: "i" } },
    { name: { $regex: escapeRegex(q), $options: "i" } }
  ];
  if (status) filter.status = status;
  if (type) filter.type = type;

  const sortOptions = {
    updatedAt: { updatedAt: -1, _id: -1 },
    createdAt: { createdAt: -1, _id: -1 },
    priority: { priority: -1, updatedAt: -1, _id: -1 },
    startAt: { startAt: 1, _id: 1 }
  };
  const [items, total] = await Promise.all([
    AdminCampaign.find(filter)
      .sort(sortOptions[sort] || sortOptions.updatedAt)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminCampaign.countDocuments(filter)
  ]);
  const revisions = await AdminCampaignRevision.find({
    campaignId: { $in: items.map(({ _id }) => _id) }
  })
    .sort({ campaignId: 1, version: -1 })
    .select("_id campaignId publishedAt placements targeting")
    .lean();
  const revisionsByCampaign = new Map();
  for (const revision of revisions) {
    const key = String(revision.campaignId);
    const existing = revisionsByCampaign.get(key) || [];
    existing.push(revision);
    revisionsByCampaign.set(key, existing);
  }
  return {
    items: items.map((campaign) => {
      const campaignRevisions = revisionsByCampaign.get(String(campaign._id)) || [];
      const currentRevision = campaignRevisions.find(({ publishedAt }) => publishedAt);
      return {
        ...campaign,
        draftRevisionId: campaignRevisions.find(({ publishedAt }) => !publishedAt)?._id || null,
        revisionSummary: currentRevision
          ? {
              placements: currentRevision.placements || [],
              platforms: currentRevision.targeting?.platforms || []
            }
          : null
      };
    }),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  };
}

export async function getAdministrativeCampaignSummary() {
  const [total, statuses] = await Promise.all([
    AdminCampaign.countDocuments(),
    AdminCampaign.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ])
  ]);
  const byStatus = Object.fromEntries(statuses.map(({ _id, count }) => [_id, count]));
  return {
    total,
    published: byStatus.published || 0,
    scheduled: byStatus.scheduled || 0,
    draft: byStatus.draft || 0,
    paused: byStatus.paused || 0,
    ended: byStatus.ended || 0,
    archived: byStatus.archived || 0
  };
}

export async function getAdministrativeCampaign(campaignId) {
  assertObjectId(campaignId, "campaign ID");
  const campaign = await AdminCampaign.findById(campaignId).lean();
  if (!campaign) throw new Error("Administrative campaign not found");
  return campaign;
}

export async function updateAdministrativeCampaignDraft({ campaignId, actorId, updates }) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(actorId, "actor ID");
  const allowed = new Set(["name", "priority", "startAt", "endAt", "timezone", "ownerId"]);
  const changes = {};
  for (const [key, value] of Object.entries(updates || {})) {
    if (!allowed.has(key)) throw new Error(`Campaign field ${key} is not editable`);
    changes[key] = value;
  }
  if (Object.keys(changes).length === 0) throw new Error("No editable campaign fields provided");
  changes.updatedBy = actorId;
  const campaign = await AdminCampaign.findOneAndUpdate(
    { _id: campaignId, status: "draft" },
    { $set: changes },
    { new: true, runValidators: true }
  ).lean();
  if (!campaign) throw new Error("Only draft administrative campaigns can be edited");
  return campaign;
}

export async function listAdministrativeCampaignRevisions(campaignId) {
  assertObjectId(campaignId, "campaign ID");
  await getAdministrativeCampaign(campaignId);
  return AdminCampaignRevision.find({ campaignId })
    .sort({ version: -1 })
    .lean();
}

export async function getAdministrativeCampaignPreview({ campaignId, revisionId }) {
  assertObjectId(campaignId, "campaign ID");
  const campaign = await getAdministrativeCampaign(campaignId);
  const filter = { campaignId, ...(revisionId ? { _id: revisionId } : { _id: campaign.currentRevisionId }) };
  if (!filter._id) throw new Error("Administrative campaign has no revision to preview");
  const revision = await AdminCampaignRevision.findOne(filter).lean();
  if (!revision) throw new Error("Administrative campaign revision not found");
  return { campaign, revision };
}

export async function duplicateAdministrativeCampaign({ campaignId, actorId, key, name }) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(actorId, "actor ID");
  const source = await getAdministrativeCampaign(campaignId);
  const sourceRevision = source.currentRevisionId
    ? await AdminCampaignRevision.findOne({ _id: source.currentRevisionId, campaignId: source._id }).lean()
    : await AdminCampaignRevision.findOne({ campaignId: source._id, publishedAt: null }).sort({ version: -1 }).lean();
  if (source.currentRevisionId && !sourceRevision) throw new Error("Source campaign revision is unavailable");

  const duplicate = await createAdministrativeCampaignDraft({
    actorId,
    input: {
      key,
      name: name || `${source.name} - copy`,
      type: source.type,
      priority: source.priority,
      startAt: source.startAt,
      endAt: source.endAt,
      timezone: source.timezone,
      ownerId: source.ownerId
    }
  });
  if (!sourceRevision) return duplicate;
  const fields = [
    "content",
    "design",
    "cta",
    "links",
    "mediaIds",
    "placements",
    "targeting",
    "frequency",
    "schedule",
    "experimentId",
    "sequenceId"
  ];
  const revision = Object.fromEntries(fields.map((field) => [field, sourceRevision[field]]));
  try {
    await createAdministrativeCampaignRevision({
      campaignId: duplicate._id,
      actorId,
      changeSummary: `Duplicated from ${source.key}`,
      revision
    });
  } catch (error) {
    await AdminCampaign.deleteOne({ _id: duplicate._id, status: "draft", revisionCounter: 0 });
    throw error;
  }
  return AdminCampaign.findById(duplicate._id).lean();
}
