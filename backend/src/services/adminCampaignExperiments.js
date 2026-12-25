import crypto from "node:crypto";
import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import AdminCampaignExperiment from "../models/AdminCampaignExperiment.js";
import AdminCampaignExperimentAssignment from "../models/AdminCampaignExperimentAssignment.js";
import AdminCampaignExperimentRevision from "../models/AdminCampaignExperimentRevision.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import { calculateExperimentMetric, fisherExactTwoSided } from "../utils/adminCampaignExperimentStats.js";

const DAY_MS = 24 * 60 * 60_000;

function assertObjectId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${label}`);
}

function sameSet(left = [], right = []) {
  return left.length === right.length
    && [...left].sort().every((value, index) => String(value) === String([...right].sort()[index]));
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function normalizeVariants(input) {
  if (!Array.isArray(input) || input.length !== 2) {
    throw new Error("An experiment requires exactly two variants");
  }
  const variants = input.map((variant) => {
    const key = String(variant?.key || "").trim().toLowerCase();
    const label = String(variant?.label || "").trim();
    assertObjectId(variant?.revisionId, "variant revision ID");
    if (!/^[a-z0-9_-]{1,32}$/.test(key) || !label || label.length > 80) {
      throw new Error("Experiment variant key or label is invalid");
    }
    if (!Number.isInteger(variant.allocation) || variant.allocation < 1 || variant.allocation > 99) {
      throw new Error("Experiment allocation must be a whole percentage from 1 to 99");
    }
    return {
      key,
      label,
      revisionId: variant.revisionId,
      allocation: variant.allocation
    };
  });
  if (new Set(variants.map(({ key }) => key)).size !== 2
    || new Set(variants.map(({ revisionId }) => String(revisionId))).size !== 2
    || variants.reduce((sum, { allocation }) => sum + allocation, 0) !== 100) {
    throw new Error("Experiment variants must be unique and allocations must total 100%");
  }
  return variants;
}

async function validateExperimentVariants(campaignId, variants) {
  const campaign = await AdminCampaign.findById(campaignId).lean();
  if (!campaign) throw new Error("Campaign not found");
  const revisions = await AdminCampaignRevision.find({
    _id: { $in: variants.map(({ revisionId }) => revisionId) },
    campaignId,
    publishedAt: { $ne: null }
  }).lean();
  if (revisions.length !== 2) throw new Error("Both experiment variants must be published revisions of the selected campaign");
  const [first, second] = revisions;
  const sameEligibility = first.campaignType === second.campaignType
    && sameSet(first.placements, second.placements)
    && stableStringify(first.targeting) === stableStringify(second.targeting)
    && stableStringify(first.schedule) === stableStringify(second.schedule)
    && stableStringify(first.frequency) === stableStringify(second.frequency);
  if (!sameEligibility) {
    throw new Error("Experiment variants must use the same type, placements, audience, schedule, and frequency rules");
  }
  if (first.sequenceId || second.sequenceId) {
    throw new Error("Campaign revisions linked to a sequence cannot be used in an experiment");
  }
  if (!variants.some(({ revisionId }) => String(revisionId) === String(campaign.currentRevisionId))) {
    throw new Error("The campaign current revision must be one of the experiment variants");
  }
  return { campaign, revisions };
}

export async function createAdministrativeCampaignExperimentDraft({ campaignId, name, actorId }) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(actorId, "actor ID");
  const campaign = await AdminCampaign.findById(campaignId).select("_id").lean();
  if (!campaign) throw new Error("Campaign not found");
  return AdminCampaignExperiment.create({
    campaignId,
    name: String(name || "").trim(),
    createdBy: actorId,
    updatedBy: actorId
  });
}

export async function createAdministrativeCampaignExperimentRevision({
  experimentId,
  actorId,
  variants: suppliedVariants,
  primaryMetric,
  minimumUniqueViewers,
  durationDays,
  changeSummary = ""
}) {
  assertObjectId(experimentId, "experiment ID");
  assertObjectId(actorId, "actor ID");
  const experiment = await AdminCampaignExperiment.findById(experimentId);
  if (!experiment) throw new Error("Experiment not found");
  if (!["draft", "paused"].includes(experiment.status)) throw new Error("Only draft or paused experiments may be revised");
  if (!["unique_ctr", "unique_conversion_rate"].includes(primaryMetric)) throw new Error("Invalid experiment primary metric");
  if (!Number.isInteger(minimumUniqueViewers) || minimumUniqueViewers < 20 || minimumUniqueViewers > 10_000) {
    throw new Error("Minimum unique viewers per variant must be between 20 and 10000");
  }
  if (!Number.isInteger(durationDays) || durationDays < 7 || durationDays > 90) {
    throw new Error("Experiment duration must be between 7 and 90 days");
  }
  const variants = normalizeVariants(suppliedVariants);
  await validateExperimentVariants(experiment.campaignId, variants);

  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const current = await AdminCampaignExperiment.findOne({
        _id: experimentId,
        revisionCounter: experiment.revisionCounter,
        status: { $in: ["draft", "paused"] }
      }).session(session);
      if (!current) throw new Error("Experiment changed concurrently");
      const version = current.revisionCounter + 1;
      const [revision] = await AdminCampaignExperimentRevision.create([{
        experimentId,
        campaignId: current.campaignId,
        version,
        variants,
        primaryMetric,
        minimumUniqueViewers,
        durationDays,
        significanceAlpha: 0.05,
        decisionRule: "fisher_exact_two_sided",
        changeSummary: String(changeSummary || "").trim(),
        createdBy: actorId
      }], { session });
      current.currentRevisionId = revision._id;
      current.revisionCounter = version;
      current.updatedBy = actorId;
      current.startedAt = null;
      current.endsAt = null;
      current.pausedAt = null;
      await current.save({ session });
      created = revision;
    });
    return created;
  } finally {
    await session.endSession();
  }
}

export async function activateAdministrativeCampaignExperiment({ experimentId, actorId, now = new Date() }) {
  assertObjectId(experimentId, "experiment ID");
  assertObjectId(actorId, "actor ID");
  const session = await mongoose.startSession();
  try {
    let activated;
    await session.withTransaction(async () => {
      const experiment = await AdminCampaignExperiment.findById(experimentId).session(session);
      if (!experiment || !["draft", "paused"].includes(experiment.status)) {
        throw new Error("Only a draft or paused experiment can be activated");
      }
      const revision = await AdminCampaignExperimentRevision.findOne({
        _id: experiment.currentRevisionId,
        experimentId
      }).session(session).lean();
      if (!revision) throw new Error("Experiment revision not found");
      const campaign = await AdminCampaign.findById(experiment.campaignId).session(session).lean();
      const campaignRevisions = await AdminCampaignRevision.find({
        _id: { $in: revision.variants.map(({ revisionId }) => revisionId) },
        campaignId: experiment.campaignId,
        publishedAt: { $ne: null }
      }).session(session).lean();
      if (!campaign || campaign.emergencyStopped || !["published", "scheduled"].includes(campaign.status)
        || campaign.startAt > now || campaign.endAt <= now
        || campaignRevisions.length !== 2
        || !revision.variants.some(({ revisionId }) => String(revisionId) === String(campaign.currentRevisionId))) {
        throw new Error("Campaign and both published variants must be active and eligible before the experiment starts");
      }
      const other = await AdminCampaignExperiment.exists({
        campaignId: experiment.campaignId,
        status: "active",
        _id: { $ne: experimentId }
      }).session(session);
      if (other) throw new Error("Another experiment is already active for this campaign");
      const currentRun = experiment.runs.find(
        ({ experimentRevisionId }) => String(experimentRevisionId) === String(revision._id)
      );
      if (currentRun?.status === "completed") throw new Error("A completed experiment revision cannot be restarted");
      if (currentRun?.endsAt <= now) throw new Error("The experiment duration has elapsed; complete the run instead of resuming it");
      const newRun = !currentRun;
      const effectiveEndsAt = newRun
        ? new Date(now.getTime() + revision.durationDays * DAY_MS)
        : currentRun.endsAt;
      experiment.status = "active";
      experiment.updatedBy = actorId;
      if (newRun) {
        experiment.runs.push({
          experimentRevisionId: revision._id,
          startedAt: now,
          endsAt: effectiveEndsAt,
          status: "active"
        });
        experiment.startedAt = now;
        experiment.endsAt = effectiveEndsAt;
      } else {
        currentRun.status = "active";
        experiment.startedAt = currentRun.startedAt;
        experiment.endsAt = currentRun.endsAt;
      }
      experiment.pausedAt = null;
      await experiment.save({ session });
      activated = experiment;
    });
    return activated;
  } finally {
    await session.endSession();
  }
}

export async function pauseAdministrativeCampaignExperiment({ experimentId, actorId, now = new Date() }) {
  assertObjectId(experimentId, "experiment ID");
  const experiment = await AdminCampaignExperiment.findOne({ _id: experimentId, status: "active" });
  if (!experiment) throw new Error("Active experiment not found");
  const run = experiment.runs.find(({ status }) => status === "active");
  if (!run) throw new Error("Active experiment run not found");
  run.status = "paused";
  experiment.status = "paused";
  experiment.pausedAt = now;
  experiment.updatedBy = actorId;
  await experiment.save();
  return experiment;
}

export async function completeAdministrativeCampaignExperiment({ experimentId, actorId, now = new Date() }) {
  assertObjectId(experimentId, "experiment ID");
  const experiment = await AdminCampaignExperiment.findOne({ _id: experimentId, status: { $in: ["active", "paused"] } });
  if (!experiment) throw new Error("Active or paused experiment not found");
  const run = experiment.runs.find(({ status }) => ["active", "paused"].includes(status));
  if (!run || run.endsAt > now) throw new Error("Experiment duration has not elapsed");
  run.status = "completed";
  run.completedAt = now;
  experiment.status = "completed";
  experiment.updatedBy = actorId;
  await experiment.save();
  return experiment;
}

export async function archiveAdministrativeCampaignExperiment({ experimentId, actorId }) {
  const experiment = await AdminCampaignExperiment.findOneAndUpdate(
    { _id: experimentId, status: { $in: ["draft", "paused", "completed"] } },
    { $set: { status: "archived", updatedBy: actorId } },
    { new: true, runValidators: true }
  );
  if (!experiment) throw new Error("Only a draft, paused, or completed experiment can be archived");
  return experiment;
}

async function collectExperimentCounts(experiment, experimentRevision, run) {
  if (!run) return new Map(experimentRevision.variants.map(({ key }) => [
    key,
    { totalImpressions: 0, uniqueViewers: 0, totalClicks: 0, uniqueClickers: 0, uniqueConversions: 0 }
  ]));
  const result = await AdminCampaignEvent.aggregate([
    {
      $match: {
        experimentId: experiment._id,
        experimentRevisionId: experimentRevision._id,
        occurredAt: { $gte: run.startedAt, $lte: run.endsAt },
        eventType: { $in: ["impression", "unique_view", "click", "conversion"] }
      }
    },
    {
      $group: {
        _id: { variant: "$experimentVariant", type: "$eventType", subject: "$subjectHash" },
        events: { $sum: 1 }
      }
    },
    {
      $group: {
        _id: { variant: "$_id.variant", type: "$_id.type" },
        uniqueSubjects: { $sum: 1 },
        totalEvents: { $sum: "$events" }
      }
    }
  ]);
  const metrics = new Map(experimentRevision.variants.map(({ key }) => [
    key,
    { totalImpressions: 0, uniqueViewers: 0, totalClicks: 0, uniqueClickers: 0, uniqueConversions: 0 }
  ]));
  for (const row of result) {
    const variant = metrics.get(row._id.variant);
    if (!variant) continue;
    if (row._id.type === "impression") variant.totalImpressions = row.totalEvents;
    if (row._id.type === "unique_view") variant.uniqueViewers = row.uniqueSubjects;
    if (row._id.type === "click") {
      variant.totalClicks = row.totalEvents;
      variant.uniqueClickers = row.uniqueSubjects;
    }
    if (row._id.type === "conversion") variant.uniqueConversions = row.uniqueSubjects;
  }
  return metrics;
}

export async function getAdministrativeCampaignExperimentReport({ experimentId, revisionId, now = new Date() }) {
  assertObjectId(experimentId, "experiment ID");
  const experiment = await AdminCampaignExperiment.findById(experimentId).lean();
  if (!experiment) throw new Error("Experiment not found");
  const revision = await AdminCampaignExperimentRevision.findOne({
    _id: revisionId || experiment.currentRevisionId,
    experimentId
  }).lean();
  if (!revision) throw new Error("Experiment revision not found");
  const run = experiment.runs.find(
    ({ experimentRevisionId }) => String(experimentRevisionId) === String(revision._id)
  );
  const counts = await collectExperimentCounts(experiment, revision, run);
  const variants = revision.variants.map((variant) => {
    const data = counts.get(variant.key);
    const successes = revision.primaryMetric === "unique_ctr" ? data.uniqueClickers : data.uniqueConversions;
    const rate = calculateExperimentMetric({
      metric: revision.primaryMetric,
      views: data.uniqueViewers,
      successes
    });
    return {
      key: variant.key,
      label: variant.label,
      revisionId: String(variant.revisionId),
      allocation: variant.allocation,
      ...data,
      uniqueCtr: calculateExperimentMetric({
        metric: "unique_ctr",
        views: data.uniqueViewers,
        successes: data.uniqueClickers
      }),
      uniqueConversionRate: calculateExperimentMetric({
        metric: "unique_conversion_rate",
        views: data.uniqueViewers,
        successes: data.uniqueConversions
      }),
      primaryMetricRate: rate
    };
  });
  const [first, second] = variants;
  const enoughSample = variants.every(({ uniqueViewers }) => uniqueViewers >= revision.minimumUniqueViewers);
  const durationElapsed = Boolean(run?.endsAt && run.endsAt <= now);
  const successes = (variant) => revision.primaryMetric === "unique_ctr"
    ? variant.uniqueClickers
    : variant.uniqueConversions;
  const pValue = fisherExactTwoSided({
    successesA: successes(first),
    failuresA: Math.max(0, first.uniqueViewers - successes(first)),
    successesB: successes(second),
    failuresB: Math.max(0, second.uniqueViewers - successes(second))
  });
  const significant = enoughSample && durationElapsed && pValue < revision.significanceAlpha;
  const leader = first.primaryMetricRate === second.primaryMetricRate
    ? null
    : first.primaryMetricRate > second.primaryMetricRate ? first.key : second.key;
  const decisionStatus = !durationElapsed
    ? "duration_pending"
    : !enoughSample
      ? "insufficient_sample"
      : !significant
        ? "not_significant"
        : "significant";
  return {
    experiment: {
      id: String(experiment._id),
      name: experiment.name,
      status: experiment.status,
      startedAt: experiment.startedAt,
      endsAt: experiment.endsAt,
      runStartedAt: run?.startedAt || null,
      runEndsAt: run?.endsAt || null
    },
    revision: {
      id: String(revision._id),
      version: revision.version,
      primaryMetric: revision.primaryMetric,
      minimumUniqueViewersPerVariant: revision.minimumUniqueViewers,
      durationDays: revision.durationDays,
      significanceAlpha: revision.significanceAlpha,
      decisionRule: revision.decisionRule
    },
    variants,
    comparison: {
      pValue,
      significant,
      leaderVariantKey: leader,
      decisionStatus,
      runStatus: run?.status || "not_started",
      winnerVariantKey: run?.winnerVariantKey || null,
      decisionReason: run?.decisionReason || null,
      decidedAt: run?.decidedAt || null,
      readyForReview: run?.status === "completed" && durationElapsed && enoughSample,
      readyForDecision: run?.status === "completed" && durationElapsed && enoughSample && significant
    }
  };
}

export async function decideAdministrativeCampaignExperiment({
  experimentId,
  actorId,
  winnerVariantKey = null,
  reason,
  now = new Date()
}) {
  assertObjectId(experimentId, "experiment ID");
  assertObjectId(actorId, "actor ID");
  const report = await getAdministrativeCampaignExperimentReport({ experimentId, now });
  const experiment = await AdminCampaignExperiment.findById(experimentId);
  const run = experiment?.runs.find(
    ({ experimentRevisionId }) => String(experimentRevisionId) === String(experiment.currentRevisionId)
  );
  if (!experiment || !run) throw new Error("Completed experiment run not found");
  if (run.decidedAt) {
    if (run.winnerVariantKey === winnerVariantKey && run.decisionReason === String(reason || "").trim()) return experiment;
    throw new Error("Experiment run already has a different decision");
  }
  if (experiment.status !== "completed" || run.status !== "completed") {
    throw new Error("Only an undecided completed experiment can be decided");
  }
  if (!report.comparison.readyForReview) {
    throw new Error("A decision requires the predeclared duration and minimum sample");
  }
  const trimmedReason = String(reason || "").trim();
  if (trimmedReason.length < 10 || trimmedReason.length > 1_000) {
    throw new Error("Decision reason must contain between 10 and 1000 characters");
  }
  if (winnerVariantKey && !report.comparison.readyForDecision) {
    throw new Error("A winner requires a statistically significant result");
  }
  if (winnerVariantKey && winnerVariantKey !== report.comparison.leaderVariantKey) {
    throw new Error("Selected winner does not match the statistically significant leading variant");
  }
  const revision = await AdminCampaignExperimentRevision.findById(experiment.currentRevisionId).lean();
  const winner = winnerVariantKey
    ? revision.variants.find(({ key }) => key === winnerVariantKey)
    : null;
  if (winnerVariantKey && !winner) throw new Error("Selected winner variant does not exist");

  const session = await mongoose.startSession();
  try {
    let decided;
    await session.withTransaction(async () => {
      const current = await AdminCampaignExperiment.findOne({ _id: experimentId, status: "completed" }).session(session);
      const currentRun = current?.runs.find(
        ({ experimentRevisionId }) => String(experimentRevisionId) === String(current?.currentRevisionId)
      );
      if (!current || !currentRun || currentRun.status !== "completed" || currentRun.decidedAt) {
        throw new Error("Experiment decision changed concurrently");
      }
      if (winner) {
        const campaign = await AdminCampaign.findOne({
          _id: current.campaignId,
          currentRevisionId: { $in: revision.variants.map(({ revisionId }) => revisionId) },
          emergencyStopped: false
        }).session(session);
        if (!campaign) throw new Error("Campaign changed or is unavailable");
        campaign.currentRevisionId = winner.revisionId;
        campaign.updatedBy = actorId;
        await campaign.save({ session });
      }
      current.winnerVariantKey = winnerVariantKey;
      current.decisionReason = trimmedReason;
      current.decisionSnapshot = report;
      current.decidedAt = now;
      current.decidedBy = actorId;
      currentRun.winnerVariantKey = winnerVariantKey;
      currentRun.decisionReason = trimmedReason;
      currentRun.decisionSnapshot = report;
      currentRun.decidedAt = now;
      currentRun.decidedBy = actorId;
      current.updatedBy = actorId;
      await current.save({ session });
      decided = current;
    });
    return decided;
  } finally {
    await session.endSession();
  }
}

export async function assignAdministrativeCampaignExperimentVariant({
  experiment,
  experimentRevision,
  subjectHash,
  now = new Date()
}) {
  if (!experiment?._id || !experimentRevision?._id || !subjectHash) {
    throw new Error("Experiment assignment context is invalid");
  }
  const existing = await AdminCampaignExperimentAssignment.findOne({
    experimentId: experiment._id,
    experimentRevisionId: experimentRevision._id,
    subjectHash
  }).lean();
  if (existing) return existing;

  const variant = selectAdministrativeCampaignExperimentVariant(experiment, experimentRevision, subjectHash);

  try {
    return await AdminCampaignExperimentAssignment.create({
      experimentId: experiment._id,
      experimentRevisionId: experimentRevision._id,
      subjectHash,
      variantKey: variant.key,
      campaignRevisionId: variant.revisionId,
      assignedAt: now
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const raced = await AdminCampaignExperimentAssignment.findOne({
      experimentId: experiment._id,
      experimentRevisionId: experimentRevision._id,
      subjectHash
    }).lean();
    if (!raced) throw error;
    return raced;
  }
}

export function selectAdministrativeCampaignExperimentVariant(experiment, experimentRevision, subjectHash) {
  const digest = crypto.createHash("sha256")
    .update(`${experiment._id}:${experimentRevision._id}:${subjectHash}`)
    .digest();
  const bucket = digest.readUInt32BE(0) % 100;
  let boundary = 0;
  for (const variant of experimentRevision.variants) {
    boundary += variant.allocation;
    if (bucket < boundary) return variant;
  }
  throw new Error("Experiment allocation does not cover the assignment bucket");
}

export async function ensureAdministrativeCampaignExperimentAssignments({
  pairs,
  subjectHash,
  now = new Date()
}) {
  if (!subjectHash) throw new Error("Experiment assignment requires a stable subject hash");
  const missing = pairs.filter(({ experiment, experimentRevision }) => (
    !experiment?._id || !experimentRevision?._id
  ));
  if (missing.length > 0) throw new Error("Experiment assignment context is invalid");
  const filters = pairs.map(({ experiment, experimentRevision }) => ({
    experimentId: experiment._id,
    experimentRevisionId: experimentRevision._id,
    subjectHash
  }));
  const existing = filters.length > 0
    ? await AdminCampaignExperimentAssignment.find({ $or: filters }).lean()
    : [];
  const existingKeys = new Set(existing.map((item) => `${item.experimentId}:${item.experimentRevisionId}`));
  const toInsert = pairs
    .filter(({ experiment, experimentRevision }) => !existingKeys.has(`${experiment._id}:${experimentRevision._id}`))
    .map(({ experiment, experimentRevision }) => {
      const variant = selectAdministrativeCampaignExperimentVariant(experiment, experimentRevision, subjectHash);
      return {
        experimentId: experiment._id,
        experimentRevisionId: experimentRevision._id,
        subjectHash,
        variantKey: variant.key,
        campaignRevisionId: variant.revisionId,
        assignedAt: now
      };
    });
  if (toInsert.length > 0) {
    try {
      await AdminCampaignExperimentAssignment.insertMany(toInsert, { ordered: false });
    } catch (error) {
      if (error?.code !== 11000 && !error?.writeErrors?.every(({ code }) => code === 11000)) throw error;
    }
  }
  return filters.length > 0
    ? AdminCampaignExperimentAssignment.find({ $or: filters }).lean()
    : [];
}

export async function listAdministrativeCampaignExperimentRevisions(experimentId) {
  assertObjectId(experimentId, "experiment ID");
  if (!await AdminCampaignExperiment.exists({ _id: experimentId })) throw new Error("Experiment not found");
  return AdminCampaignExperimentRevision.find({ experimentId }).sort({ version: -1 }).lean();
}

export async function listAdministrativeCampaignExperiments({ page = 1, limit = 20, status } = {}) {
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    AdminCampaignExperiment.find(filter)
      .populate("campaignId", "key name status")
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminCampaignExperiment.countDocuments(filter)
  ]);
  return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}
