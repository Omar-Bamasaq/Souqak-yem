import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignSequence from "../models/AdminCampaignSequence.js";
import AdminCampaignSequenceEnrollment from "../models/AdminCampaignSequenceEnrollment.js";
import AdminCampaignSequenceRevision from "../models/AdminCampaignSequenceRevision.js";
import AdminCampaignSequenceTrigger from "../models/AdminCampaignSequenceTrigger.js";
import AdminCampaignExperiment from "../models/AdminCampaignExperiment.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import StoreProfile from "../models/StoreProfile.js";
import User from "../models/User.js";

const DAY_MS = 24 * 60 * 60_000;

function assertObjectId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${label}`);
}

function isVerified(user) {
  return user?.isVerifiedSeller === true
    || user?.verified === true
    || user?.verificationStatus === "verified"
    || Boolean(user?.verifiedAt);
}

export async function createAdministrativeCampaignSequence({ key, name, priority = 100, actorId }) {
  assertObjectId(actorId, "actor ID");
  if (!Number.isInteger(priority) || priority < 0 || priority > 1_000) {
    throw new Error("Sequence priority must be a whole number between 0 and 1000");
  }
  return AdminCampaignSequence.create({
    key: String(key || "").trim().toLowerCase(),
    name: String(name || "").trim(),
    priority,
    createdBy: actorId,
    updatedBy: actorId
  });
}

export async function createAdministrativeCampaignSequenceRevision({
  sequenceId,
  actorId,
  entryEvent = "user_registered",
  exitGoal = "none",
  expiresAfterDays,
  steps: suppliedSteps,
  changeSummary = ""
}) {
  assertObjectId(sequenceId, "sequence ID");
  assertObjectId(actorId, "actor ID");
  const sequence = await AdminCampaignSequence.findById(sequenceId);
  if (!sequence) throw new Error("Sequence not found");
  if (!["draft", "paused"].includes(sequence.status)) throw new Error("Only draft or paused sequences may be revised");
  if (entryEvent !== "user_registered") throw new Error("Unsupported sequence entry event");
  if (!["none", "verified_account", "active_store"].includes(exitGoal)) throw new Error("Unsupported sequence exit goal");
  if (!Number.isInteger(expiresAfterDays) || expiresAfterDays < 1 || expiresAfterDays > 365) {
    throw new Error("Sequence expiry must be between 1 and 365 days");
  }
  if (!Array.isArray(suppliedSteps) || suppliedSteps.length < 1 || suppliedSteps.length > 20) {
    throw new Error("A sequence must contain between 1 and 20 steps");
  }
  const steps = suppliedSteps.map((step) => {
    assertObjectId(step?.campaignId, "step campaign ID");
    assertObjectId(step?.campaignRevisionId, "step campaign revision ID");
    const key = String(step?.key || "").trim().toLowerCase();
    const title = String(step?.title || "").trim();
    const placementKey = String(step?.placementKey || "").trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,64}$/.test(key) || !title || title.length > 120
      || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(placementKey)) {
      throw new Error("Sequence step key, title, or placement is invalid");
    }
    const waitMs = step.waitMs ?? 0;
    if (!Number.isSafeInteger(waitMs) || waitMs < 0 || waitMs > 90 * DAY_MS) {
      throw new Error("Sequence delays must be whole milliseconds between zero and 90 days");
    }
    const condition = step.condition || "always";
    const onConditionFalse = step.onConditionFalse || "skip";
    if (!["always", "account_unverified", "no_active_store"].includes(condition)
      || !["wait", "skip", "exit"].includes(onConditionFalse)) {
      throw new Error("Unsupported sequence step condition or false-condition policy");
    }
    return { key, title, campaignId: step.campaignId, campaignRevisionId: step.campaignRevisionId, placementKey, waitMs, condition, onConditionFalse };
  });
  if (new Set(steps.map(({ key }) => key)).size !== steps.length
    || new Set(steps.map(({ campaignId }) => String(campaignId))).size !== steps.length) {
    throw new Error("Sequence steps and campaign references must be unique");
  }
  const maxPathDelay = steps.reduce((sum, step) => sum + step.waitMs, 0);
  if (maxPathDelay > expiresAfterDays * DAY_MS) {
    throw new Error("Sequence expiry must cover the maximum configured step delay");
  }

  const revisionIds = steps.map(({ campaignRevisionId }) => campaignRevisionId);
  const campaigns = await AdminCampaign.find({
    _id: { $in: steps.map(({ campaignId }) => campaignId) }
  }).lean();
  const revisions = await AdminCampaignRevision.find({
    _id: { $in: revisionIds },
    publishedAt: { $ne: null }
  }).lean();
  const campaignById = new Map(campaigns.map((campaign) => [String(campaign._id), campaign]));
  const revisionById = new Map(revisions.map((revision) => [String(revision._id), revision]));
  for (const step of steps) {
    const campaign = campaignById.get(String(step.campaignId));
    const revision = revisionById.get(String(step.campaignRevisionId));
    if (!campaign || !revision || String(revision.campaignId) !== String(campaign._id)
      || String(campaign.currentRevisionId) !== String(revision._id)
      || !revision.placements.includes(step.placementKey)
      || String(revision.sequenceId || "") !== String(sequenceId)) {
      throw new Error("Each sequence step must point to a published current campaign revision linked to this sequence and placement");
    }
  }
  const experiment = await AdminCampaignExperiment.exists({
    campaignId: { $in: steps.map(({ campaignId }) => campaignId) },
    status: "active"
  });
  if (experiment) throw new Error("Campaigns in an active experiment cannot be used in a sequence");

  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const current = await AdminCampaignSequence.findOne({
        _id: sequenceId,
        revisionCounter: sequence.revisionCounter,
        status: { $in: ["draft", "paused"] }
      }).session(session);
      if (!current) throw new Error("Sequence changed concurrently");
      const version = current.revisionCounter + 1;
      const [revision] = await AdminCampaignSequenceRevision.create([{
        sequenceId,
        version,
        entryEvent,
        exitGoal,
        expiresAfterDays,
        steps,
        changeSummary: String(changeSummary || "").trim(),
        createdBy: actorId
      }], { session });
      current.currentRevisionId = revision._id;
      current.revisionCounter = version;
      current.updatedBy = actorId;
      await current.save({ session });
      created = revision;
    });
    return created;
  } finally {
    await session.endSession();
  }
}

export async function activateAdministrativeCampaignSequence({ sequenceId, actorId, now = new Date() }) {
  assertObjectId(sequenceId, "sequence ID");
  assertObjectId(actorId, "actor ID");
  const session = await mongoose.startSession();
  try {
    let activated;
    await session.withTransaction(async () => {
      const sequence = await AdminCampaignSequence.findById(sequenceId).session(session);
      if (!sequence || !["draft", "paused"].includes(sequence.status)) throw new Error("Only a draft or paused sequence can be activated");
      const revision = await AdminCampaignSequenceRevision.findOne({
        _id: sequence.currentRevisionId,
        sequenceId
      }).session(session).lean();
      if (!revision) throw new Error("Sequence revision not found");
      const steps = revision.steps;
      const [campaigns, campaignRevisions] = await Promise.all([
        AdminCampaign.find({ _id: { $in: steps.map(({ campaignId }) => campaignId) } }).session(session).lean(),
        AdminCampaignRevision.find({
          _id: { $in: steps.map(({ campaignRevisionId }) => campaignRevisionId) },
          publishedAt: { $ne: null }
        }).session(session).lean()
      ]);
      const campaignById = new Map(campaigns.map((campaign) => [String(campaign._id), campaign]));
      const revisionById = new Map(campaignRevisions.map((campaignRevision) => [String(campaignRevision._id), campaignRevision]));
      const valid = steps.every((step) => {
        const campaign = campaignById.get(String(step.campaignId));
        const campaignRevision = revisionById.get(String(step.campaignRevisionId));
        return campaign && !campaign.emergencyStopped && ["published", "scheduled"].includes(campaign.status)
          && campaign.startAt <= now && campaign.endAt > now
          && String(campaign.currentRevisionId) === String(campaignRevision?._id)
          && campaignRevision.placements.includes(step.placementKey)
          && String(campaignRevision.sequenceId || "") === String(sequenceId);
      });
      if (!valid) throw new Error("All sequence campaigns must be current, published, linked, and available before activation");
      const activeExperiment = await AdminCampaignExperiment.exists({
        campaignId: { $in: steps.map(({ campaignId }) => campaignId) },
        status: "active"
      }).session(session);
      if (activeExperiment) throw new Error("A sequence cannot use a campaign in an active experiment");
      sequence.status = "active";
      sequence.activatedAt ||= now;
      sequence.pausedAt = null;
      sequence.updatedBy = actorId;
      await sequence.save({ session });
      activated = sequence;
    });
    return activated;
  } finally {
    await session.endSession();
  }
}

export async function pauseAdministrativeCampaignSequence({ sequenceId, actorId, now = new Date() }) {
  const sequence = await AdminCampaignSequence.findOneAndUpdate(
    { _id: sequenceId, status: "active" },
    { $set: { status: "paused", pausedAt: now, updatedBy: actorId } },
    { new: true, runValidators: true }
  );
  if (!sequence) throw new Error("Active sequence not found");
  return sequence;
}

export async function archiveAdministrativeCampaignSequence({ sequenceId, actorId }) {
  const session = await mongoose.startSession();
  try {
    let archived;
    await session.withTransaction(async () => {
      const sequence = await AdminCampaignSequence.findOneAndUpdate(
        { _id: sequenceId, status: { $in: ["draft", "paused"] } },
        { $set: { status: "archived", updatedBy: actorId } },
        { new: true, session, runValidators: true }
      );
      if (!sequence) throw new Error("Only a draft or paused sequence can be archived");
      await AdminCampaignSequenceEnrollment.updateMany(
        { sequenceId, status: "active" },
        { $set: { status: "exited", exitReason: "sequence_archived", pendingReservationId: null, pendingReservationExpiresAt: null } },
        { session }
      );
      archived = sequence;
    });
    return archived;
  } finally {
    await session.endSession();
  }
}

export async function getAdministrativeCampaignSequenceCampaignOptions(sequenceId) {
  assertObjectId(sequenceId, "sequence ID");
  if (!await AdminCampaignSequence.exists({ _id: sequenceId })) throw new Error("Sequence not found");
  const revisions = await AdminCampaignRevision.find({
    sequenceId,
    publishedAt: { $ne: null }
  })
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();
  const currentRevisions = revisions.filter((revision) => revision.placements?.length);
  const campaigns = currentRevisions.length
    ? await AdminCampaign.find({
      _id: { $in: currentRevisions.map(({ campaignId }) => campaignId) },
      currentRevisionId: { $in: currentRevisions.map(({ _id }) => _id) },
      status: { $in: ["published", "scheduled"] }
    }).select("_id key name type currentRevisionId").lean()
    : [];
  const campaignById = new Map(campaigns.map((campaign) => [String(campaign._id), campaign]));
  return currentRevisions
    .map((revision) => {
      const campaign = campaignById.get(String(revision.campaignId));
      if (!campaign || String(campaign.currentRevisionId) !== String(revision._id)) return null;
      return {
        campaignId: String(campaign._id),
        campaignKey: campaign.key,
        campaignName: campaign.name,
        campaignType: campaign.type,
        campaignRevisionId: String(revision._id),
        revisionVersion: revision.version,
        placements: revision.placements,
        content: revision.content,
        design: revision.design,
        cta: revision.cta
      };
    })
    .filter(Boolean);
}

export async function expireAdministrativeCampaignSequenceEnrollments({ now = new Date(), limit = 1_000 } = {}) {
  const dueIds = await AdminCampaignSequenceEnrollment.find({
    status: "active",
    expiresAt: { $lte: now }
  })
    .select("_id")
    .sort({ expiresAt: 1 })
    .limit(Math.min(Math.max(limit, 1), 5_000))
    .lean();
  if (dueIds.length === 0) return 0;
  const result = await AdminCampaignSequenceEnrollment.updateMany(
    { _id: { $in: dueIds.map(({ _id }) => _id) }, status: "active", expiresAt: { $lte: now } },
    {
      $set: {
        status: "expired",
        exitReason: "sequence_expired",
        pendingReservationId: null,
        pendingReservationExpiresAt: null
      }
    }
  );
  return result.modifiedCount;
}

export async function recordAdministrativeCampaignUserRegistration({
  userId,
  eventId = `user-registered:${String(userId)}`,
  now = new Date()
}) {
  assertObjectId(userId, "user ID");
  let trigger;
  try {
    trigger = await AdminCampaignSequenceTrigger.findOneAndUpdate(
      { eventId },
      {
        $setOnInsert: {
          eventId,
          eventType: "user_registered",
          userId,
          occurredAt: now,
          status: "pending"
        }
      },
      { upsert: true, new: true, runValidators: true }
    ).lean();
  } catch (error) {
    if (error?.code !== 11000) throw error;
    trigger = await AdminCampaignSequenceTrigger.findOne({ eventId }).lean();
    if (!trigger) throw error;
  }
  if (trigger.status !== "pending") return trigger;

  const session = await mongoose.startSession();
  try {
    let processed;
    await session.withTransaction(async () => {
      const current = await AdminCampaignSequenceTrigger.findOne({ eventId, status: "pending" }).session(session);
      if (!current) {
        processed = await AdminCampaignSequenceTrigger.findOne({ eventId }).session(session).lean();
        return;
      }
      const existing = await AdminCampaignSequenceEnrollment.findOne({
        userId,
        status: "active"
      }).session(session).lean();
      if (existing) {
        current.status = "ignored";
        current.resultReason = "active_sequence_exists";
        current.processedAt = now;
        await current.save({ session });
        processed = current;
        return;
      }
      const user = await User.findOne({
        _id: userId,
        isDisabled: { $ne: true },
        isDeleted: { $ne: true }
      }).session(session).lean();
      if (!user) {
        current.status = "ignored";
        current.resultReason = "user_unavailable";
        current.processedAt = now;
        await current.save({ session });
        processed = current;
        return;
      }
      const activeSequences = await AdminCampaignSequence.find({ status: "active" })
        .sort({ priority: -1, createdAt: 1, _id: 1 })
        .session(session)
        .lean();
      const revisions = activeSequences.length
        ? await AdminCampaignSequenceRevision.find({
          _id: { $in: activeSequences.map(({ currentRevisionId }) => currentRevisionId).filter(Boolean) },
          entryEvent: "user_registered"
        }).session(session).lean()
        : [];
      const revisionById = new Map(revisions.map((revision) => [String(revision._id), revision]));
      let selected = null;
      for (const sequence of activeSequences) {
        const revision = revisionById.get(String(sequence.currentRevisionId));
        const firstStep = revision?.steps?.[0];
        if (!firstStep) continue;
        const campaign = await AdminCampaign.findOne({
          _id: firstStep.campaignId,
          status: { $in: ["published", "scheduled"] },
          emergencyStopped: false,
          currentRevisionId: firstStep.campaignRevisionId,
          startAt: { $lte: now },
          endAt: { $gt: now }
        }).session(session).lean();
        if (!campaign) continue;
        selected = { sequence, revision };
        break;
      }
      if (!selected) {
        current.status = "ignored";
        current.resultReason = "no_active_sequence";
        current.processedAt = now;
        await current.save({ session });
        processed = current;
        return;
      }
      const { sequence, revision } = selected;
      const firstStep = revision.steps[0];
      const enrollment = await AdminCampaignSequenceEnrollment.create([{
        sequenceId: sequence._id,
        sequenceRevisionId: revision._id,
        userId,
        entryEventId: eventId,
        status: "active",
        currentStepIndex: 0,
        enteredAt: now,
        nextStepAt: new Date(now.getTime() + firstStep.waitMs),
        expiresAt: new Date(now.getTime() + revision.expiresAfterDays * DAY_MS)
      }], { session });
      current.status = "processed";
      current.enrollmentId = enrollment[0]._id;
      current.resultReason = "enrolled";
      current.processedAt = now;
      await current.save({ session });
      processed = current;
    });
    return processed;
  } finally {
    await session.endSession();
  }
}

export async function processPendingAdministrativeCampaignSequenceTriggers({ limit = 100 } = {}) {
  const pending = await AdminCampaignSequenceTrigger.find({ status: "pending" })
    .sort({ occurredAt: 1, _id: 1 })
    .limit(Math.min(Math.max(limit, 1), 500))
    .lean();
  for (const trigger of pending) {
    await recordAdministrativeCampaignUserRegistration({
      userId: trigger.userId,
      eventId: trigger.eventId,
      now: trigger.occurredAt
    });
  }
  return pending.length;
}

export async function recordAdministrativeCampaignUserRegistrationSafely(context) {
  try {
    return await recordAdministrativeCampaignUserRegistration(context);
  } catch (error) {
    console.error("Administrative campaign sequence registration trigger failed:", error);
    return { status: "pending", resultReason: "trigger_processing_failed" };
  }
}

export async function evaluateAdministrativeCampaignSequenceStep({
  enrollment,
  sequenceRevision,
  user,
  storeTypes = [],
  now = new Date()
}) {
  if (!enrollment || enrollment.status !== "active") return null;
  if (enrollment.expiresAt <= now) {
    await AdminCampaignSequenceEnrollment.updateOne(
      { _id: enrollment._id, status: "active", expiresAt: { $lte: now } },
      { $set: { status: "expired", exitReason: "sequence_expired", pendingReservationId: null, pendingReservationExpiresAt: null } }
    );
    return null;
  }
  const exitGoalReached = sequenceRevision.exitGoal === "verified_account"
    ? isVerified(user)
    : sequenceRevision.exitGoal === "active_store" && storeTypes.length > 0;
  if (exitGoalReached) {
    await AdminCampaignSequenceEnrollment.updateOne(
      { _id: enrollment._id, status: "active" },
      { $set: { status: "exited", exitReason: `goal:${sequenceRevision.exitGoal}`, pendingReservationId: null, pendingReservationExpiresAt: null } }
    );
    return null;
  }
  if (enrollment.nextStepAt > now) return null;
  const step = sequenceRevision.steps[enrollment.currentStepIndex];
  if (!step) return null;
  const conditionMet = step.condition === "always"
    || (step.condition === "account_unverified" && !isVerified(user))
    || (step.condition === "no_active_store" && storeTypes.length === 0);
  if (!conditionMet) {
    if (step.onConditionFalse === "skip") {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const current = await AdminCampaignSequenceEnrollment.findOne({
            _id: enrollment._id,
            status: "active",
            currentStepIndex: enrollment.currentStepIndex,
            pendingReservationId: null
          }).session(session);
          if (!current) return;
          current.stepHistory.push({ stepKey: step.key, outcome: "skipped_condition", occurredAt: now });
          current.lastStepCompletedAt = now;
          current.currentStepIndex += 1;
          if (current.currentStepIndex >= sequenceRevision.steps.length) {
            current.status = "completed";
            current.completedAt = now;
            current.exitReason = "all_steps_resolved";
          } else {
            current.nextStepAt = new Date(now.getTime() + sequenceRevision.steps[current.currentStepIndex].waitMs);
          }
          await current.save({ session });
        });
      } finally {
        await session.endSession();
      }
    } else if (step.onConditionFalse === "exit") {
      await AdminCampaignSequenceEnrollment.updateOne(
        { _id: enrollment._id, status: "active", currentStepIndex: enrollment.currentStepIndex },
        { $set: { status: "exited", exitReason: "step_condition_false", completedAt: now } }
      );
    }
    return null;
  }
  return step;
}

export async function advanceAdministrativeCampaignSequenceOnImpression({
  reservation,
  session,
  now = new Date()
}) {
  if (!reservation.sequenceEnrollmentId) return;
  const enrollment = await AdminCampaignSequenceEnrollment.findOne({
    _id: reservation.sequenceEnrollmentId,
    status: "active",
    pendingReservationId: reservation.reservationId
  }).session(session);
  if (!enrollment) throw new Error("Campaign sequence reservation is no longer current");
  const revision = await AdminCampaignSequenceRevision.findById(enrollment.sequenceRevisionId).session(session).lean();
  const step = revision?.steps?.[enrollment.currentStepIndex];
  if (!step || step.key !== reservation.sequenceStepKey
    || String(step.campaignId) !== String(reservation.campaignId)
    || String(step.campaignRevisionId) !== String(reservation.revisionId)) {
    throw new Error("Campaign sequence step does not match the delivery reservation");
  }
  enrollment.stepHistory.push({ stepKey: step.key, outcome: "impressed", occurredAt: now });
  enrollment.lastStepCompletedAt = now;
  enrollment.pendingReservationId = null;
  enrollment.pendingReservationExpiresAt = null;
  enrollment.currentStepIndex += 1;
  if (enrollment.currentStepIndex >= revision.steps.length) {
    enrollment.status = "completed";
    enrollment.completedAt = now;
    enrollment.exitReason = "all_steps_impressed";
  } else {
    enrollment.nextStepAt = new Date(now.getTime() + revision.steps[enrollment.currentStepIndex].waitMs);
  }
  await enrollment.save({ session });
}

export async function getAdministrativeCampaignSequenceStats(sequenceId) {
  assertObjectId(sequenceId, "sequence ID");
  const [counts, sequence] = await Promise.all([
    AdminCampaignSequenceEnrollment.aggregate([
      { $match: { sequenceId: new mongoose.Types.ObjectId(sequenceId) } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]),
    AdminCampaignSequence.findById(sequenceId).select("currentRevisionId").lean()
  ]);
  if (!sequence) throw new Error("Sequence not found");
  const revision = await AdminCampaignSequenceRevision.findById(sequence.currentRevisionId).lean();
  const enrollmentCounts = { active: 0, completed: 0, exited: 0, expired: 0, total: 0 };
  for (const item of counts) {
    enrollmentCounts[item._id] = item.count;
    enrollmentCounts.total += item.count;
  }
  const stepCounts = revision
    ? await AdminCampaignSequenceEnrollment.aggregate([
      { $match: { sequenceId: new mongoose.Types.ObjectId(sequenceId) } },
      { $unwind: "$stepHistory" },
      {
        $group: {
          _id: "$stepHistory.stepKey",
          impressed: { $sum: { $cond: [{ $eq: ["$stepHistory.outcome", "impressed"] }, 1, 0] } },
          skipped: { $sum: { $cond: [{ $eq: ["$stepHistory.outcome", "skipped_condition"] }, 1, 0] } }
        }
      }
    ])
    : [];
  return { enrollmentCounts, stepCounts };
}

export async function listAdministrativeCampaignSequenceRevisions(sequenceId) {
  assertObjectId(sequenceId, "sequence ID");
  if (!await AdminCampaignSequence.exists({ _id: sequenceId })) throw new Error("Sequence not found");
  return AdminCampaignSequenceRevision.find({ sequenceId }).sort({ version: -1 }).lean();
}

export async function listAdministrativeCampaignSequences({ page = 1, limit = 20, status } = {}) {
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    AdminCampaignSequence.find(filter)
      .sort({ priority: -1, updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminCampaignSequence.countDocuments(filter)
  ]);
  const counts = items.length
    ? await AdminCampaignSequenceEnrollment.aggregate([
      { $match: { sequenceId: { $in: items.map(({ _id }) => _id) } } },
      { $group: { _id: { sequenceId: "$sequenceId", status: "$status" }, count: { $sum: 1 } } }
    ])
    : [];
  const countBySequence = new Map();
  for (const row of counts) {
    const id = String(row._id.sequenceId);
    const target = countBySequence.get(id) || { active: 0, completed: 0, exited: 0, expired: 0, total: 0 };
    target[row._id.status] = row.count;
    target.total += row.count;
    countBySequence.set(id, target);
  }
  return {
    items: items.map((item) => ({ ...item, enrollmentCounts: countBySequence.get(String(item._id)) || { active: 0, completed: 0, exited: 0, expired: 0, total: 0 } })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  };
}
