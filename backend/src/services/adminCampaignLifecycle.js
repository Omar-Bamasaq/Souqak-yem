import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";

const ALLOWED_TRANSITIONS = Object.freeze({
  draft: ["scheduled", "published", "ended"],
  scheduled: ["published", "paused", "ended"],
  published: ["paused", "ended"],
  paused: ["published", "ended"],
  ended: ["archived"],
  archived: []
});

export function canTransitionAdministrativeCampaign(fromStatus, toStatus) {
  return ALLOWED_TRANSITIONS[fromStatus]?.includes(toStatus) === true;
}

function assertObjectId(value, fieldName) {
  if (!mongoose.isObjectIdOrHexString(value)) {
    throw new Error(`Invalid ${fieldName}`);
  }
}

async function findCampaign(campaignId) {
  assertObjectId(campaignId, "campaign ID");
  const campaign = await AdminCampaign.findById(campaignId).lean();
  if (!campaign) throw new Error("Administrative campaign not found");
  return campaign;
}

async function assertPublishedRevision(campaign) {
  if (!campaign.currentRevisionId) {
    throw new Error("Administrative campaign has no published revision");
  }
  const revision = await AdminCampaignRevision.findOne({
    _id: campaign.currentRevisionId,
    campaignId: campaign._id,
    publishedAt: { $ne: null }
  }).select("_id").lean();
  if (!revision) throw new Error("Administrative campaign references an invalid published revision");
}

async function updateCampaignStatus(campaign, toStatus, actorId, changes = {}) {
  assertObjectId(actorId, "actor ID");
  const result = await AdminCampaign.collection.findOneAndUpdate(
    { _id: campaign._id, status: campaign.status },
    {
      $set: {
        status: toStatus,
        updatedBy: new mongoose.Types.ObjectId(actorId),
        updatedAt: new Date(),
        ...changes
      },
      $inc: { __v: 1 }
    },
    { returnDocument: "after" }
  );
  if (!result || result.value === null) {
    throw new Error("Administrative campaign changed concurrently; retry the operation");
  }
  return result.value || result;
}

export async function transitionAdministrativeCampaign({
  campaignId,
  toStatus,
  actorId,
  now = new Date()
}) {
  const campaign = await findCampaign(campaignId);
  if (!canTransitionAdministrativeCampaign(campaign.status, toStatus)) {
    throw new Error(`Cannot transition administrative campaign from ${campaign.status} to ${toStatus}`);
  }

  if (toStatus === "published") {
    await assertPublishedRevision(campaign);
    if (campaign.emergencyStopped) throw new Error("Emergency-stopped campaigns cannot be resumed");
    if (campaign.endAt <= now) throw new Error("An ended campaign cannot be published");
    if (campaign.startAt > now) throw new Error("A campaign cannot be published before its start time");
  }

  if (toStatus === "scheduled" && campaign.startAt <= now) {
    throw new Error("A campaign whose start time has passed cannot be scheduled");
  }

  if (toStatus === "archived" && campaign.status !== "ended") {
    throw new Error("Only ended administrative campaigns can be archived");
  }

  return updateCampaignStatus(campaign, toStatus, actorId);
}

export async function stopAdministrativeCampaignEmergency({ campaignId, actorId }) {
  const campaign = await findCampaign(campaignId);
  if (!["scheduled", "published", "paused"].includes(campaign.status)) {
    throw new Error("Only scheduled, published, or paused campaigns can be emergency-stopped");
  }
  if (campaign.emergencyStopped && campaign.status === "paused") return campaign;
  return updateCampaignStatus(campaign, "paused", actorId, { emergencyStopped: true });
}

export async function resumeAdministrativeCampaignAfterEmergency({ campaignId, actorId, now = new Date() }) {
  const campaign = await findCampaign(campaignId);
  if (!campaign.emergencyStopped || campaign.status !== "paused") {
    throw new Error("Campaign is not in emergency-stop pause");
  }
  if (campaign.endAt <= now) {
    return updateCampaignStatus(campaign, "ended", actorId, { emergencyStopped: false });
  }
  await assertPublishedRevision(campaign);
  if (campaign.startAt > now) {
    return updateCampaignStatus(campaign, "scheduled", actorId, { emergencyStopped: false });
  }
  return updateCampaignStatus(campaign, "published", actorId, { emergencyStopped: false });
}

export async function resumeAdministrativeCampaign({ campaignId, actorId, now = new Date() }) {
  const campaign = await findCampaign(campaignId);
  if (campaign.status !== "paused") {
    throw new Error("Only paused administrative campaigns can be resumed");
  }
  if (campaign.emergencyStopped) {
    return resumeAdministrativeCampaignAfterEmergency({ campaignId, actorId, now });
  }
  await assertPublishedRevision(campaign);
  if (campaign.endAt <= now) {
    return updateCampaignStatus(campaign, "ended", actorId);
  }
  const status = campaign.startAt > now ? "scheduled" : "published";
  return updateCampaignStatus(campaign, status, actorId);
}

export async function expireAdministrativeCampaigns({ now = new Date(), limit = 100 } = {}) {
  const candidates = await AdminCampaign.find({
    status: { $in: ["scheduled", "published", "paused"] },
    endAt: { $lte: now }
  })
    .select("_id status")
    .sort({ endAt: 1 })
    .limit(Math.min(Math.max(Number(limit) || 1, 1), 500))
    .lean();

  let expired = 0;
  for (const campaign of candidates) {
    const result = await AdminCampaign.collection.updateOne(
      { _id: campaign._id, status: campaign.status, endAt: { $lte: now } },
      {
        $set: { status: "ended", updatedAt: now },
        $inc: { __v: 1 }
      }
    );
    if (result.matchedCount === 1) expired += 1;
  }
  return { expired };
}

export async function activateScheduledAdministrativeCampaigns({ now = new Date(), limit = 100 } = {}) {
  const candidates = await AdminCampaign.find({
    status: "scheduled",
    startAt: { $lte: now },
    endAt: { $gt: now },
    emergencyStopped: false,
    currentRevisionId: { $ne: null }
  })
    .select("_id status currentRevisionId")
    .sort({ startAt: 1 })
    .limit(Math.min(Math.max(Number(limit) || 1, 1), 500))
    .lean();

  let activated = 0;
  for (const campaign of candidates) {
    const revision = await AdminCampaignRevision.findOne({
      _id: campaign.currentRevisionId,
      campaignId: campaign._id,
      publishedAt: { $ne: null }
    }).select("_id").lean();
    if (!revision) continue;
    const result = await AdminCampaign.collection.updateOne(
      {
        _id: campaign._id,
        status: "scheduled",
        startAt: { $lte: now },
        endAt: { $gt: now },
        emergencyStopped: false,
        currentRevisionId: campaign.currentRevisionId
      },
      {
        $set: { status: "published", updatedAt: now },
        $inc: { __v: 1 }
      }
    );
    if (result.matchedCount === 1) activated += 1;
  }
  return { activated };
}
