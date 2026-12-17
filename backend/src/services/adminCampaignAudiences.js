import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignAudience from "../models/AdminCampaignAudience.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import { validateAdministrativeCampaignRuleReferences } from "./adminCampaignRevisions.js";

function assertObjectId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${label}`);
}

async function getAudienceReferences(audienceId) {
  const revisions = await AdminCampaignRevision.find({
    "targeting.savedAudience.audienceId": audienceId
  })
    .select("_id version campaignId targeting.savedAudience.version")
    .lean();
  if (revisions.length === 0) return [];
  const campaigns = await AdminCampaign.find({
    _id: { $in: revisions.map(({ campaignId }) => campaignId) }
  })
    .select("_id name status")
    .lean();
  const byId = new Map(campaigns.map((campaign) => [String(campaign._id), campaign]));
  return revisions.map((revision) => ({
    campaignId: String(revision.campaignId),
    campaignName: byId.get(String(revision.campaignId))?.name || "حملة غير متاحة",
    campaignStatus: byId.get(String(revision.campaignId))?.status || "unknown",
    revisionId: String(revision._id),
    revisionVersion: revision.version,
    audienceVersion: revision.targeting?.savedAudience?.version || null
  }));
}

export async function listAdministrativeCampaignAudiences() {
  const records = await AdminCampaignAudience.find({})
    .sort({ audienceId: 1, version: -1 })
    .lean();
  const latestByAudience = new Map();
  const versionCounts = new Map();
  for (const record of records) {
    const key = String(record.audienceId);
    versionCounts.set(key, (versionCounts.get(key) || 0) + 1);
    if (!latestByAudience.has(key)) latestByAudience.set(key, record);
  }
  const latest = [...latestByAudience.values()].filter((audience) => !audience.archivedAt);
  const linkedRevisions = latest.length
    ? await AdminCampaignRevision.find({
      "targeting.savedAudience.audienceId": { $in: latest.map(({ audienceId }) => audienceId) }
    })
      .select("campaignId targeting.savedAudience.audienceId")
      .lean()
    : [];
  const linkedCounts = new Map();
  for (const revision of linkedRevisions) {
    const key = String(revision.targeting.savedAudience.audienceId);
    linkedCounts.set(key, (linkedCounts.get(key) || 0) + 1);
  }
  return latest.map((audience) => ({
    ...audience,
    versionCount: versionCounts.get(String(audience.audienceId)) || 1,
    linkedRevisionCount: linkedCounts.get(String(audience.audienceId)) || 0
  }));
}

export async function getAdministrativeCampaignAudience(audienceId) {
  assertObjectId(audienceId, "audience ID");
  const [versions, links] = await Promise.all([
    AdminCampaignAudience.find({ audienceId }).sort({ version: -1 }).lean(),
    getAudienceReferences(audienceId)
  ]);
  if (versions.length === 0) throw new Error("Saved audience not found");
  return {
    versions,
    links,
    latest: versions[0]
  };
}

export async function createAdministrativeCampaignAudience({ actorId, name, description = "", rules }) {
  assertObjectId(actorId, "actor ID");
  await validateAdministrativeCampaignRuleReferences(rules);
  const audienceId = new mongoose.Types.ObjectId();
  const [audience] = await AdminCampaignAudience.create([{
    audienceId,
    version: 1,
    name,
    description,
    rules,
    createdBy: actorId
  }]);
  return audience;
}

export async function updateAdministrativeCampaignAudience({ actorId, audienceId, name, description = "", rules }) {
  assertObjectId(actorId, "actor ID");
  assertObjectId(audienceId, "audience ID");
  await validateAdministrativeCampaignRuleReferences(rules);
  const latest = await AdminCampaignAudience.findOne({ audienceId, archivedAt: null })
    .sort({ version: -1 })
    .lean();
  if (!latest) throw new Error("Saved audience is not available");
  const [next] = await AdminCampaignAudience.create([{
    audienceId,
    version: latest.version + 1,
    name,
    description,
    rules,
    createdBy: actorId,
    updatedBy: actorId
  }]);
  return next;
}

export async function duplicateAdministrativeCampaignAudience({ actorId, audienceId, name }) {
  assertObjectId(actorId, "actor ID");
  assertObjectId(audienceId, "audience ID");
  const source = await AdminCampaignAudience.findOne({ audienceId, archivedAt: null })
    .sort({ version: -1 })
    .lean();
  if (!source) throw new Error("Saved audience is not available");
  return createAdministrativeCampaignAudience({
    actorId,
    name,
    description: source.description,
    rules: source.rules
  });
}

export async function archiveAdministrativeCampaignAudience({ actorId, audienceId }) {
  assertObjectId(actorId, "actor ID");
  assertObjectId(audienceId, "audience ID");
  const links = await getAudienceReferences(audienceId);
  if (links.length > 0) {
    const error = new Error("Saved audience is still linked to campaign revisions");
    error.code = "AUDIENCE_IN_USE";
    error.links = links;
    throw error;
  }
  const latest = await AdminCampaignAudience.findOne({ audienceId, archivedAt: null })
    .sort({ version: -1 });
  if (!latest) throw new Error("Saved audience is not available");
  latest.archivedAt = new Date();
  latest.updatedBy = actorId;
  await latest.save();
  return latest;
}
