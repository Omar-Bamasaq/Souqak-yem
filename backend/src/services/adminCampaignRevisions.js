import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";

const REVISION_FIELDS = [
  "content",
  "design",
  "cta",
  "links",
  "mediaIds",
  "placements",
  "targeting",
  "frequency",
  "schedule",
  "campaignType",
  "experimentId",
  "sequenceId"
];
const EDITABLE_REVISION_FIELDS = REVISION_FIELDS.filter((field) => field !== "campaignType");

function assertObjectId(value, fieldName) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${fieldName}`);
}

function copyRevisionFields(revision) {
  return Object.fromEntries(REVISION_FIELDS.map((field) => [field, revision[field]]));
}

async function validatePlacements(placements, campaignType) {
  if (!Array.isArray(placements) || placements.length === 0) {
    throw new Error("A campaign revision requires at least one placement");
  }
  const records = await AdminCampaignPlacement.find({ key: { $in: placements }, enabled: true })
    .select("key allowedTypes")
    .lean();
  if (records.length !== placements.length) {
    throw new Error("A revision references an unregistered or disabled placement");
  }
  const byKey = new Map(records.map((placement) => [placement.key, placement]));
  for (const key of placements) {
    if (!byKey.get(key)?.allowedTypes.includes(campaignType)) {
      throw new Error(`Placement ${key} does not support campaign type ${campaignType}`);
    }
  }
}

async function getCampaign(campaignId, session) {
  assertObjectId(campaignId, "campaign ID");
  const query = AdminCampaign.findById(campaignId);
  if (session) query.session(session);
  const campaign = await query.lean();
  if (!campaign) throw new Error("Administrative campaign not found");
  if (["ended", "archived"].includes(campaign.status)) {
    throw new Error("Cannot create revisions for an ended or archived campaign");
  }
  return campaign;
}

export async function createAdministrativeCampaignRevision({
  campaignId,
  actorId,
  changeSummary,
  revision
}) {
  assertObjectId(actorId, "actor ID");
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const campaign = await getCampaign(campaignId, session);
      if (revision?.campaignType && revision.campaignType !== campaign.type) {
        throw new Error("Revision campaign type must match its campaign");
      }
      await validatePlacements(revision?.placements, campaign.type);

      const updated = await AdminCampaign.findOneAndUpdate(
        { _id: campaign._id, revisionCounter: campaign.revisionCounter },
        {
          $inc: { revisionCounter: 1 },
          $set: { updatedBy: actorId, updatedAt: new Date() }
        },
        { new: true, session, runValidators: true }
      ).lean();
      if (!updated) throw new Error("Administrative campaign changed concurrently");

      const [document] = await AdminCampaignRevision.create([{
        ...revision,
        campaignId: campaign._id,
        version: updated.revisionCounter,
        campaignType: campaign.type,
        createdBy: actorId,
        changeSummary: changeSummary || ""
      }], { session });
      created = document;
    });
    return created;
  } finally {
    await session.endSession();
  }
}

export async function updateAdministrativeCampaignDraftRevision({
  campaignId,
  revisionId,
  actorId,
  updates
}) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(revisionId, "revision ID");
  assertObjectId(actorId, "actor ID");
  const revision = await AdminCampaignRevision.findById(revisionId);
  if (!revision) throw new Error("Administrative campaign revision not found");
  if (String(revision.campaignId) !== String(campaignId)) {
    throw new Error("Administrative campaign revision not found");
  }
  if (revision.publishedAt) throw new Error("Published administrative campaign revisions are immutable");
  const campaign = await AdminCampaign.findById(revision.campaignId).lean();
  if (!campaign || ["ended", "archived"].includes(campaign.status)) {
    throw new Error("Revision campaign is not editable");
  }

  const allowed = new Set([...EDITABLE_REVISION_FIELDS, "changeSummary"]);
  const changed = {};
  for (const [field, value] of Object.entries(updates || {})) {
    if (!allowed.has(field)) throw new Error(`Revision field ${field} is not editable`);
    changed[field] = value;
  }
  if (changed.placements || changed.campaignType) {
    await validatePlacements(changed.placements || revision.placements, changed.campaignType || revision.campaignType);
  }
  Object.assign(revision, changed);
  revision.updatedBy = actorId;
  await revision.save();
  return revision;
}

export async function publishAdministrativeCampaignRevision({
  campaignId,
  revisionId,
  actorId,
  now = new Date()
}) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(revisionId, "revision ID");
  assertObjectId(actorId, "actor ID");
  const session = await mongoose.startSession();
  try {
    let published;
    await session.withTransaction(async () => {
      const campaign = await getCampaign(campaignId, session);
      const revision = await AdminCampaignRevision.findOne({
        _id: revisionId,
        campaignId,
        publishedAt: null
      }).session(session);
      if (!revision) throw new Error("Revision is not an unpublished revision of this campaign");
      await validatePlacements(revision.placements, campaign.type);
      revision.publishedAt = now;
      await revision.save({ session });

      const nextStatus = campaign.status === "paused"
        ? "paused"
        : campaign.startAt > now
          ? "scheduled"
          : "published";
      const result = await AdminCampaign.collection.findOneAndUpdate(
        { _id: campaign._id, status: campaign.status, currentRevisionId: campaign.currentRevisionId },
        {
          $set: {
            currentRevisionId: revision._id,
            status: nextStatus,
            updatedBy: new mongoose.Types.ObjectId(actorId),
            updatedAt: now
          },
          $inc: { __v: 1 }
        },
        { returnDocument: "after", session }
      );
      if (!result || result.value === null) throw new Error("Administrative campaign changed concurrently");
      published = { campaign: result.value || result, revision };
    });
    return published;
  } finally {
    await session.endSession();
  }
}

export async function restoreAdministrativeCampaignRevision({
  campaignId,
  sourceRevisionId,
  actorId,
  changeSummary
}) {
  assertObjectId(sourceRevisionId, "source revision ID");
  const source = await AdminCampaignRevision.findById(sourceRevisionId).lean();
  if (!source || String(source.campaignId) !== String(campaignId)) {
    throw new Error("Source revision does not belong to this campaign");
  }
  return createAdministrativeCampaignRevision({
    campaignId,
    actorId,
    changeSummary: changeSummary || `Restored revision ${source.version}`,
    revision: copyRevisionFields(source)
  });
}
