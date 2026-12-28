import crypto from "node:crypto";
import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignPushFrequencyState from "../models/AdminCampaignPushFrequencyState.js";
import AdminCampaignPushJob from "../models/AdminCampaignPushJob.js";
import AdminCampaignPushRecipient from "../models/AdminCampaignPushRecipient.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import NativePushDevice from "../models/NativePushDevice.js";
import { isAuthSessionActive } from "./authSessions.js";
import StoreProfile from "../models/StoreProfile.js";
import User from "../models/User.js";
import { getAdministrativeCampaignRuleReferences } from "../utils/adminCampaignTargeting.js";
import { getAdministrativeCampaignFrequencyBucket } from "../utils/adminCampaignFrequency.js";
import { isWithinAdministrativeCampaignSchedule } from "../utils/adminCampaignSchedule.js";
import { administrativeCampaignUserSubjectHash } from "./adminCampaignTokens.js";
import { evaluateAdministrativeCampaignEligibility, evaluateAdministrativeCampaignUserEligibility } from "./adminCampaignEligibility.js";
import { isAdministrativeCampaignEmergencyActive } from "./adminCampaignEmergency.js";
import { ensureMissingAdministrativeCampaignPlacements } from "./adminCampaignPlacements.js";
import {
  getAdministrativeCampaignPushTransportStatus,
  removeExpiredAdministrativeCampaignPushSubscriptions,
  sendAdministrativeCampaignPushSubscription,
  sendAdministrativeCampaignNativePush
} from "./adminCampaignPushTransport.js";

const WEB_PUSH = "push.web";
const NATIVE_PUSH = "push.native";
const pushPlatform = (placementKey) => placementKey === NATIVE_PUSH ? "native" : "web";
const pushConsentFilter = (placementKey) => placementKey === NATIVE_PUSH
  ? { nativeCampaignPushConsent: true }
  : { "campaignPushConsent.enabled": true, "pushSubscriptions.0": { $exists: true } };

function availableNativeDevices(userIds, now) {
  return NativePushDevice.find({ userId: { $in: userIds }, expiresAt: { $gt: now } })
    .select("userId platform appVersion").sort({ updatedAt: -1 }).lean();
}

async function nativeSubscriptions(userId, now) {
  const candidates = await NativePushDevice.find({ userId, expiresAt: { $gt: now } })
    .select("+token").sort({ updatedAt: -1 }).limit(8).lean();
  const active = await Promise.all(candidates.map(async (device) =>
    await isAuthSessionActive(device.sessionId, userId, now) ? device : null));
  return active.filter(Boolean);
}

const PAGE_SIZE = 50;
const SEND_BATCH_SIZE = 10;
const MAX_ATTEMPTS = 3;
const JOB_LEASE_MS = 120_000;
const RECIPIENT_LEASE_MS = 120_000;
const RETRY_BASE_MS = 30_000;
const RETENTION_MS = 31 * 24 * 60 * 60_000;
let workerTimer = null;
let workerRunning = false;

function idString(value) {
  return value == null ? null : String(value);
}

function assertObjectId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ${label}`);
}

function safeInternalUrl(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    && !/[\\\u0000-\u001f]/.test(value)
    ? value
    : "/";
}

function pushPayload(revision, { jobId = null, campaignId = null, test = false } = {}) {
  return {
    title: `${test ? "اختبار: " : ""}${String(revision.content?.title || "سوقك").slice(0, 100)}`,
    body: String(revision.content?.description || "").slice(0, 300),
    icon: "/pwa/icon-192x192.png",
    badge: "/pwa/icon-96x96.png",
    data: {
      url: safeInternalUrl(revision.cta?.url),
      ...(jobId && campaignId
        ? { campaignPush: { jobId: String(jobId), campaignId: String(campaignId), revisionId: String(revision._id) } }
        : {})
    }
  };
}

async function getPublishedPushCampaign(campaignId, revisionId, eligibilityAt = new Date(), expectedPlacement) {
  assertObjectId(campaignId, "campaign ID");
  assertObjectId(revisionId, "campaign revision ID");
  const [campaign, revision] = await Promise.all([
    AdminCampaign.findById(campaignId).lean(),
    AdminCampaignRevision.findById(revisionId).lean()
  ]);
  const channels = (revision?.placements || []).filter((key) => key === WEB_PUSH || key === NATIVE_PUSH);
  if (channels.length !== 1 || (expectedPlacement && channels[0] !== expectedPlacement)) {
    throw new Error("Push campaign must have exactly one matching delivery placement");
  }
  const [placementKey] = channels;
  const platform = pushPlatform(placementKey);
  await ensureMissingAdministrativeCampaignPlacements([placementKey]);
  const placement = await AdminCampaignPlacement.findOne({ key: placementKey, enabled: true }).lean();
  if (!campaign || !revision || !placement) throw new Error("Published push campaign is unavailable");
  if (campaign.type !== "push" || revision.campaignType !== "push"
    || idString(campaign.currentRevisionId) !== idString(revision._id)
    || idString(revision.campaignId) !== idString(campaign._id)
    || !revision.publishedAt
    || placement.surface !== "push"
    || ![platform, "both"].includes(placement.channel)
    || ![platform, "both"].includes(placement.client)
    || !placement.allowedTypes.includes("push")) {
    throw new Error("Only the current published push campaign revision can be sent");
  }
  if (!["published", "scheduled"].includes(campaign.status)
    || campaign.emergencyStopped
    || campaign.startAt > eligibilityAt
    || campaign.endAt <= eligibilityAt
    || !isWithinAdministrativeCampaignSchedule({
      schedule: revision.schedule,
      campaignTimezone: campaign.timezone,
      now: eligibilityAt
    })) {
    throw new Error("Push campaign is not currently active");
  }
  if (revision.sequenceId || revision.experimentId) {
    throw new Error("Push campaigns cannot be sent from an experiment or sequence revision");
  }
  if (["per_session", "once_per_app_version"].includes(revision.frequency?.mode)) {
    throw new Error("Push campaigns cannot use session- or app-version-based frequency limits");
  }
  return { campaign, revision, placement, placementKey, platform };
}

function getFrequencyKey(campaignId, subjectHash, bucket) {
  return crypto.createHash("sha256")
    .update(`${campaignId}:${subjectHash}:${bucket.mode}:${bucket.periodKey}`)
    .digest("hex");
}

async function reservePushFrequency({ campaign, revision, subjectHash, now }) {
  const bucket = getAdministrativeCampaignFrequencyBucket({
    frequency: revision.frequency,
    campaignId: campaign._id,
    revisionId: revision._id,
    now,
    timezone: revision.schedule?.timezone || campaign.timezone
  });
  if (!bucket) return null;
  const key = getFrequencyKey(campaign._id, subjectHash, bucket);
  const cleanupAt = new Date(Math.max(now.getTime(), campaign.endAt.getTime()) + RETENTION_MS);
  try {
    await AdminCampaignPushFrequencyState.updateOne(
      { key },
      {
        $setOnInsert: {
          key,
          campaignId: campaign._id,
          subjectKey: subjectHash,
          mode: bucket.mode,
          periodKey: bucket.periodKey,
          acceptedCount: 0,
          unknownCount: 0,
          pendingCount: 0,
          lastAttemptedAt: null,
          cleanupAt
        }
      },
      { upsert: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
  const filter = { key };
  if (bucket.mode === "cooldown") {
    filter.pendingCount = 0;
    filter.$or = [
      { lastAttemptedAt: null },
      { lastAttemptedAt: { $lte: new Date(now.getTime() - bucket.cooldownMs) } }
    ];
  } else {
    filter.$expr = {
      $lt: [
        {
          $add: [
            { $ifNull: ["$acceptedCount", 0] },
            { $ifNull: ["$unknownCount", 0] },
            { $ifNull: ["$pendingCount", 0] }
          ]
        },
        bucket.maxCount
      ]
    };
  }
  const state = await AdminCampaignPushFrequencyState.findOneAndUpdate(
    filter,
    { $inc: { pendingCount: 1 }, $max: { cleanupAt } },
    { new: true }
  ).lean();
  return state ? key : null;
}

async function finishPushFrequencyReservation(key, outcome, now = new Date()) {
  if (!key) return;
  const update = { $inc: { pendingCount: -1 } };
  if (outcome === "accepted") {
    update.$inc.acceptedCount = 1;
    update.$set = { lastAttemptedAt: now };
  } else if (outcome === "unknown") {
    update.$inc.unknownCount = 1;
    update.$set = { lastAttemptedAt: now };
  }
  await AdminCampaignPushFrequencyState.updateOne(
    { key, pendingCount: { $gt: 0 } },
    update
  );
}

async function getAudienceEventStates(users, revision, now) {
  const references = getAdministrativeCampaignRuleReferences(revision.targeting?.rules);
  if (references.campaignIds.size === 0) return new Map();
  const subjects = users.map((user) => administrativeCampaignUserSubjectHash(user._id));
  const events = await AdminCampaignEvent.find({
    subjectHash: { $in: subjects },
    campaignId: { $in: [...references.campaignIds] },
    eventType: { $in: ["impression", "click", "push_click"] },
    occurredAt: { $lte: now }
  }).select("subjectHash campaignId eventType").lean();
  const bySubject = new Map();
  for (const event of events) {
    const state = bySubject.get(event.subjectHash) || { seenCampaignIds: new Set(), clickedCampaignIds: new Set() };
    const campaignId = idString(event.campaignId).toLowerCase();
    if (event.eventType === "impression") state.seenCampaignIds.add(campaignId);
    if (["click", "push_click"].includes(event.eventType)) state.clickedCampaignIds.add(campaignId);
    bySubject.set(event.subjectHash, state);
  }
  return bySubject;
}

async function createRecipientSnapshotBatch(job, campaign, revision, placement, now) {
  const platform = pushPlatform(placement.key);
  const users = await User.find({
    _id: job.cursorAfterUserId ? { $gt: job.cursorAfterUserId } : { $exists: true },
    isDisabled: { $ne: true },
    isDeleted: { $ne: true },
    ...pushConsentFilter(placement.key)
  })
    .sort({ _id: 1 })
    .limit(PAGE_SIZE)
    .select("_id role createdAt lastSeen isVerifiedSeller verificationStatus")
    .lean();
  if (users.length === 0) {
    await AdminCampaignPushJob.updateOne(
      { _id: job._id, leaseOwner: job.leaseOwner },
      { $set: { enumerationComplete: true, leaseExpiresAt: now } }
    );
    return;
  }

  const userIds = users.map(({ _id }) => _id);
  const [stores, eventStates, devices] = await Promise.all([
    StoreProfile.find({ userId: { $in: userIds }, status: "active" }).select("userId storeType").lean(),
    getAudienceEventStates(users, revision, now),
    platform === "native" ? availableNativeDevices(userIds, now) : []
  ]);
  const storeTypesByUser = new Map();
  for (const store of stores) {
    const key = idString(store.userId);
    const storeTypes = storeTypesByUser.get(key) || [];
    storeTypes.push(store.storeType);
    storeTypesByUser.set(key, storeTypes);
  }

  const devicesByUser = new Map();
  for (const device of devices) {
    const id = idString(device.userId);
    const registrations = devicesByUser.get(id) || [];
    if (registrations.length < 8) registrations.push(device);
    devicesByUser.set(id, registrations);
  }
  const eligible = [];
  for (const user of users) {
    const subjectHash = administrativeCampaignUserSubjectHash(user._id);
    const registrations = platform === "native" ? devicesByUser.get(idString(user._id)) || [] : [null];
    const targeted = registrations.some((device) => evaluateAdministrativeCampaignEligibility({
      campaign,
      revision,
      placement,
      context: {
        authenticated: true,
        user,
        storeTypes: storeTypesByUser.get(idString(user._id)) || [],
        categoryId: null,
        cityId: null,
        governorateId: null,
        placementKey: placement.key,
        surface: "push",
        platform,
        os: device?.platform ?? null,
        appVersion: device?.appVersion ?? null,
        subjectHash,
        now,
        ...(eventStates.get(subjectHash) || { seenCampaignIds: new Set(), clickedCampaignIds: new Set() })
      },
      now
    }).eligible);
    if (targeted) eligible.push({ jobId: job._id, userId: user._id });
  }

  if (eligible.length > 0) {
    await AdminCampaignPushRecipient.bulkWrite(
      eligible.map(({ jobId, userId }) => ({
        updateOne: {
          filter: { jobId, userId },
          update: {
            $setOnInsert: {
              jobId,
              userId,
              status: "pending",
              attemptCount: 0,
              cleanupAt: new Date(job.scheduledAt.getTime() + 90 * 24 * 60 * 60_000)
            }
          },
          upsert: true
        }
      })),
      { ordered: false }
    );
  }

  await AdminCampaignPushJob.updateOne(
    { _id: job._id, leaseOwner: job.leaseOwner },
    {
      $set: {
        cursorAfterUserId: users[users.length - 1]._id,
        enumerationComplete: users.length < PAGE_SIZE,
        leaseExpiresAt: now
      },
      $inc: { scannedCount: users.length }
    }
  );
}

async function currentJobContext(job, now) {
  if (await isAdministrativeCampaignEmergencyActive()) return { error: "توقف الإرسال بسبب الإيقاف الطارئ للحملات." };
  try {
    const context = await getPublishedPushCampaign(job.campaignId, job.revisionId, now, job.placementKey || WEB_PUSH);
    if (context.platform === "native" && !getAdministrativeCampaignPushTransportStatus("native").configured) {
      return { error: "Native Push campaign transport is disabled" };
    }
    return context;
  } catch (error) {
    return { error: error.message };
  }
}

async function stopJob(job, reason, now) {
  const result = await AdminCampaignPushRecipient.updateMany(
    { jobId: job._id, status: "pending" },
    { $set: { status: "skipped", resultCode: "job_stopped", completedAt: now } }
  );
  await AdminCampaignPushJob.updateOne(
    { _id: job._id, leaseOwner: job.leaseOwner },
    {
      $set: { status: "stopped", stopReason: reason, completedAt: now, leaseOwner: null, leaseExpiresAt: null },
      ...(result.modifiedCount ? { $inc: { skippedCount: result.modifiedCount } } : {})
    }
  );
}

async function markExpiredRecipientAttemptsUnknown(job, now) {
  const stale = await AdminCampaignPushRecipient.find({
    jobId: job._id,
    status: "processing",
    leaseExpiresAt: { $lte: now }
  }).select("_id frequencyKey").lean();
  if (stale.length === 0) return;
  for (const recipient of stale) {
    const changed = await AdminCampaignPushRecipient.updateOne(
      { _id: recipient._id, status: "processing", leaseExpiresAt: { $lte: now } },
      { $set: { status: "unknown", resultCode: "worker_lease_expired", completedAt: now, leaseExpiresAt: null } }
    );
    if (changed.modifiedCount !== 1) continue;
    await finishPushFrequencyReservation(recipient.frequencyKey, "unknown", now);
    await AdminCampaignPushJob.updateOne(
      { _id: job._id, leaseOwner: job.leaseOwner },
      { $inc: { unknownCount: 1 } }
    );
  }
}

async function completeJobIfDrained(job, now) {
  const pending = await AdminCampaignPushRecipient.exists({
    jobId: job._id,
    status: { $in: ["pending", "processing"] }
  });
  const refreshed = await AdminCampaignPushJob.findById(job._id).select("enumerationComplete").lean();
  if (!pending && refreshed?.enumerationComplete) {
    const eligibleCount = await AdminCampaignPushRecipient.countDocuments({ jobId: job._id });
    await AdminCampaignPushJob.updateOne(
      { _id: job._id, leaseOwner: job.leaseOwner, status: "processing" },
      {
        $set: {
          status: "completed",
          completedAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          eligibleCount
        }
      }
    );
    return true;
  }
  await AdminCampaignPushJob.updateOne(
    { _id: job._id, leaseOwner: job.leaseOwner, status: "processing" },
    { $set: { leaseExpiresAt: now, leaseOwner: null } }
  );
  return false;
}

async function deliverRecipient(job, recipient, now) {
  const activeJob = await AdminCampaignPushJob.exists({
    _id: job._id,
    status: "processing",
    leaseOwner: job.leaseOwner
  });
  if (!activeJob) {
    await finishRecipient(job, recipient, "skipped", "job_stopped_before_send", now);
    return "stopped";
  }
  const context = await currentJobContext(job, now);
  if (context.error) {
    await stopJob(job, context.error, now);
    return "stopped";
  }
  const { campaign, revision, placement, platform } = context;
  const user = await User.findOne({
    _id: recipient.userId,
    isDisabled: { $ne: true },
    isDeleted: { $ne: true },
    ...pushConsentFilter(placement.key)
  }).select("_id pushSubscriptions").lean();
  const subscriptions = !user ? [] : platform === "native" ? await nativeSubscriptions(user._id, now) : user.pushSubscriptions ?? [];
  if (!subscriptions.length) {
    await finishRecipient(job, recipient, "skipped", "consent_or_subscription_missing", now);
    return "skipped";
  }
  const subjectHash = administrativeCampaignUserSubjectHash(user._id);
  const eligibilityContext = { campaign, revision, placement, userId: user._id, subjectHash, platform, now };
  const targets = platform === "web"
    ? (await evaluateAdministrativeCampaignUserEligibility(eligibilityContext)).eligible ? subscriptions : []
    : (await Promise.all(subscriptions.map(async (device) => {
      const eligibility = await evaluateAdministrativeCampaignUserEligibility({
        ...eligibilityContext, os: device.platform, appVersion: device.appVersion
      });
      return eligibility.eligible ? device : null;
    }))).filter(Boolean);
  if (!targets.length) {
    await finishRecipient(job, recipient, "skipped", "audience_no_longer_eligible", now);
    return "skipped";
  }

  const frequencyKey = await reservePushFrequency({ campaign, revision, subjectHash, now });
  if (!frequencyKey) {
    await finishRecipient(job, recipient, "skipped", "frequency_limit", now);
    return "skipped";
  }
  await AdminCampaignPushRecipient.updateOne(
    { _id: recipient._id, status: "processing" },
    { $set: { frequencyKey } }
  );

  if (platform === "native" && !(await AdminCampaignPushJob.exists({
    _id: job._id, status: "processing", leaseOwner: job.leaseOwner
  }))) {
    await finishRecipient(job, { ...recipient, frequencyKey }, "skipped", "job_stopped_before_send", now);
    return "stopped";
  }
  if (platform === "native" && !(await User.exists({
    _id: recipient.userId, nativeCampaignPushConsent: true, isDisabled: { $ne: true }, isDeleted: { $ne: true }
  }))) {
    await finishRecipient(job, { ...recipient, frequencyKey }, "skipped", "consent_or_subscription_missing", now);
    return "skipped";
  }

  const payload = pushPayload(revision, { jobId: job._id, campaignId: campaign._id });
  const send = platform === "native" ? sendAdministrativeCampaignNativePush : sendAdministrativeCampaignPushSubscription;
  const results = await Promise.all(targets.map((subscription) => send(subscription, payload)));
  if (platform === "web") {
    const expiredEndpoints = results.flatMap((result, index) => result.status === "expired" ? [targets[index].endpoint] : []);
    await removeExpiredAdministrativeCampaignPushSubscriptions(user._id, expiredEndpoints);
  }

  if (results.some(({ status }) => status === "accepted")) {
    await finishPushFrequencyReservation(frequencyKey, "accepted", now);
    await finishRecipient(job, recipient, "accepted", "provider_accepted", now, { frequencyKey: null, frequencyFinalized: true });
    return "accepted";
  }
  if (results.some(({ status }) => status === "unknown")) {
    await finishPushFrequencyReservation(frequencyKey, "unknown", now);
    await finishRecipient(job, recipient, "unknown", "provider_result_unknown", now, { frequencyKey: null, frequencyFinalized: true });
    return "unknown";
  }
  if (results.some(({ status }) => status === "retryable") && recipient.attemptCount < MAX_ATTEMPTS) {
    await finishPushFrequencyReservation(frequencyKey, "failed", now);
    const delay = RETRY_BASE_MS * (2 ** Math.max(recipient.attemptCount - 1, 0));
    await AdminCampaignPushRecipient.updateOne(
      { _id: recipient._id, status: "processing" },
      {
        $set: {
          status: "pending",
          frequencyKey: null,
          nextAttemptAt: new Date(now.getTime() + delay),
          leaseExpiresAt: null,
          resultCode: "provider_retryable"
        }
      }
    );
    return "retry";
  }
  await finishPushFrequencyReservation(frequencyKey, "failed", now);
  await finishRecipient(job, recipient, results.every(({ status }) => status === "expired") ? "skipped" : "failed",
    results.every(({ status }) => status === "expired") ? "subscriptions_expired" : "provider_rejected",
    now,
    { frequencyKey: null, frequencyFinalized: true });
  return "failed";
}

async function finishRecipient(job, recipient, status, resultCode, now, options = {}) {
  const changed = await AdminCampaignPushRecipient.updateOne(
    { _id: recipient._id, status: "processing" },
    {
      $set: {
        status,
        resultCode,
        completedAt: now,
        leaseExpiresAt: null,
        ...(options.frequencyKey !== undefined ? { frequencyKey: options.frequencyKey } : {})
      }
    }
  );
  if (changed.modifiedCount !== 1) return;
  if (!options.frequencyFinalized && recipient.frequencyKey) {
    await finishPushFrequencyReservation(recipient.frequencyKey, status === "unknown" ? "unknown" : "failed", now);
  }
  const counter = {
    accepted: "acceptedCount",
    failed: "failedCount",
    unknown: "unknownCount",
    skipped: "skippedCount"
  }[status];
  if (counter) {
    await AdminCampaignPushJob.updateOne(
      { _id: job._id, leaseOwner: job.leaseOwner },
      { $inc: { [counter]: 1 } }
    );
  }
}

async function processClaimedJob(job, now) {
  await markExpiredRecipientAttemptsUnknown(job, now);
  const context = await currentJobContext(job, now);
  if (context.error) {
    await stopJob(job, context.error, now);
    return;
  }
  if (!job.enumerationComplete) {
    await createRecipientSnapshotBatch(job, context.campaign, context.revision, context.placement, now);
    return;
  }

  const exhausted = await AdminCampaignPushRecipient.find({
    jobId: job._id,
    status: "pending",
    attemptCount: { $gte: MAX_ATTEMPTS },
    $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }]
  }).select("_id").limit(SEND_BATCH_SIZE).lean();
  for (const recipient of exhausted) {
    const changed = await AdminCampaignPushRecipient.updateOne(
      { _id: recipient._id, status: "pending", attemptCount: { $gte: MAX_ATTEMPTS } },
      { $set: { status: "failed", resultCode: "retry_limit_reached", completedAt: now } }
    );
    if (changed.modifiedCount) {
      await AdminCampaignPushJob.updateOne(
        { _id: job._id, leaseOwner: job.leaseOwner },
        { $inc: { failedCount: 1 } }
      );
    }
  }

  for (let index = 0; index < SEND_BATCH_SIZE; index += 1) {
    const currentJob = await AdminCampaignPushJob.findOne({ _id: job._id, status: "processing", leaseOwner: job.leaseOwner }).lean();
    if (!currentJob) return;
    const recipient = await AdminCampaignPushRecipient.findOneAndUpdate(
      {
        jobId: job._id,
        status: "pending",
        attemptCount: { $lt: MAX_ATTEMPTS },
        $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }]
      },
      {
        $set: { status: "processing", leaseExpiresAt: new Date(now.getTime() + RECIPIENT_LEASE_MS), nextAttemptAt: null },
        $inc: { attemptCount: 1 }
      },
      { new: true, sort: { createdAt: 1 } }
    ).lean();
    if (!recipient) break;
    const outcome = await deliverRecipient(currentJob, recipient, now);
    if (outcome === "stopped") return;
  }
  await completeJobIfDrained(job, now);
}

export async function createAdministrativeCampaignPushJob({
  campaignId,
  revisionId,
  actorId,
  scheduledAt,
  idempotencyKey,
  now = new Date()
}) {
  assertObjectId(actorId, "actor ID");
  const scheduledDate = new Date(scheduledAt);
  if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= now) {
    throw new Error("جدولة إرسال الإشعار يجب أن تكون في المستقبل.");
  }
  if (scheduledDate.getTime() > now.getTime() + 90 * 24 * 60 * 60_000) {
    throw new Error("لا يمكن جدولة الإرسال لأكثر من 90 يومًا.");
  }
  const { campaign, revision, placementKey, platform } = await getPublishedPushCampaign(campaignId, revisionId, scheduledDate);
  if (platform === "native" && !getAdministrativeCampaignPushTransportStatus("native").configured) {
    throw new Error("Push campaign transport is not configured");
  }
  if (scheduledDate < campaign.startAt || scheduledDate >= campaign.endAt) {
    throw new Error("موعد الإرسال يجب أن يقع ضمن فترة الحملة.");
  }
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
    throw new Error("مفتاح طلب الإرسال غير صالح.");
  }
  try {
    return await AdminCampaignPushJob.create({
      idempotencyKey,
      campaignId: campaign._id,
      revisionId: revision._id,
      placementKey,
      createdBy: actorId,
      scheduledAt: scheduledDate,
      timezone: "Asia/Aden"
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await AdminCampaignPushJob.findOne({ idempotencyKey }).lean();
    if (!existing
      || idString(existing.campaignId) !== idString(campaign._id)
      || idString(existing.revisionId) !== idString(revision._id)
      || (existing.placementKey || WEB_PUSH) !== placementKey
      || new Date(existing.scheduledAt).getTime() !== scheduledDate.getTime()) {
      throw new Error("مفتاح الإرسال مستخدم لطلب مختلف.");
    }
    return existing;
  }
}

export async function sendAdministrativeCampaignPushTest({ campaignId, revisionId, actorId, now = new Date() }) {
  assertObjectId(actorId, "actor ID");
  if (await isAdministrativeCampaignEmergencyActive()) throw new Error("إيقاف الحملات الإداري الطارئ مفعّل.");
  const { campaign, revision, platform } = await getPublishedPushCampaign(campaignId, revisionId, now);
  const user = await User.findOne({
    _id: actorId,
    isDisabled: { $ne: true },
    isDeleted: { $ne: true },
    ...(platform === "native" ? { nativeCampaignPushConsent: true } : { "pushSubscriptions.0": { $exists: true } })
  }).select("_id pushSubscriptions").lean();
  if (platform === "native") {
    if (!getAdministrativeCampaignPushTransportStatus("native").configured) throw new Error("Push campaign transport is not configured");
    const devices = user ? await nativeSubscriptions(user._id, now) : [];
    if (!devices.length) throw new Error("Push campaign test needs an active Native device and consent");
    const results = await Promise.all(devices.map((device) =>
      sendAdministrativeCampaignNativePush(device, pushPayload(revision, { test: true }))));
    const provider = getAdministrativeCampaignPushTransportStatus("native").mode;
    if (results.some(({ status }) => status === "accepted")) return { status: "provider_accepted", provider, campaignId: idString(campaign._id) };
    return { status: results.some(({ status }) => status === "unknown") ? "unknown" : "failed", provider };
  }
  if (!user?.pushSubscriptions?.length) throw new Error("لا يوجد اشتراك متصفح نشط لحسابك لاستقبال الاختبار.");
  const results = await Promise.all(user.pushSubscriptions.map((subscription) =>
    sendAdministrativeCampaignPushSubscription(subscription, pushPayload(revision, { test: true }))
  ));
  const provider = results.find(({ provider: name }) => name)?.provider || getAdministrativeCampaignPushTransportStatus().mode;
  const expired = results
    .map((result, index) => ({ result, endpoint: user.pushSubscriptions[index].endpoint }))
    .filter(({ result }) => result.status === "expired")
    .map(({ endpoint }) => endpoint);
  await removeExpiredAdministrativeCampaignPushSubscriptions(user._id, expired);
  if (results.some(({ status }) => status === "accepted")) {
    return { status: "provider_accepted", provider, campaignId: idString(campaign._id) };
  }
  if (results.some(({ status }) => status === "unknown")) return { status: "unknown", provider };
  return { status: results.every(({ status }) => status === "expired") ? "subscription_expired" : "failed", provider };
}

export function getAdministrativeCampaignPushStatus() {
  return { ...getAdministrativeCampaignPushTransportStatus(), native: getAdministrativeCampaignPushTransportStatus("native") };
}

export async function estimateAdministrativeCampaignPushAudience({ campaignId, revisionId, scheduledAt, now = new Date() }) {
  const scheduledDate = new Date(scheduledAt);
  if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= now) {
    throw new Error("موعد الإرسال التقديري يجب أن يكون في المستقبل.");
  }
  const { placementKey } = await getPublishedPushCampaign(campaignId, revisionId, scheduledDate);
  const upperBound = await User.countDocuments({
    isDisabled: { $ne: true },
    isDeleted: { $ne: true },
    ...pushConsentFilter(placementKey)
  });
  return { upperBound, isApproximate: true };
}

export async function listAdministrativeCampaignPushJobs({ page = 1, limit = 20 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const [items, total] = await Promise.all([
    AdminCampaignPushJob.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .select("-idempotencyKey -leaseOwner -cursorAfterUserId")
      .populate("campaignId", "name key status")
      .lean(),
    AdminCampaignPushJob.countDocuments()
  ]);
  return {
    items: items.map((job) => ({
      id: idString(job._id),
      campaign: job.campaignId ? { id: idString(job.campaignId._id), name: job.campaignId.name, key: job.campaignId.key, status: job.campaignId.status } : null,
      revisionId: idString(job.revisionId),
      placementKey: job.placementKey || WEB_PUSH,
      scheduledAt: job.scheduledAt,
      timezone: job.timezone,
      status: job.status,
      stopReason: job.stopReason,
      counts: {
        scanned: job.scannedCount,
        eligible: job.eligibleCount,
        accepted: job.acceptedCount,
        failed: job.failedCount,
        unknown: job.unknownCount,
        skipped: job.skippedCount
      },
      createdAt: job.createdAt,
      completedAt: job.completedAt
    })),
    pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) }
  };
}

export async function cancelAdministrativeCampaignPushJob(jobId, actorId, now = new Date()) {
  assertObjectId(jobId, "push job ID");
  assertObjectId(actorId, "actor ID");
  const job = await AdminCampaignPushJob.findOneAndUpdate(
    { _id: jobId, status: { $in: ["scheduled", "processing"] } },
    { $set: { status: "cancelled", stopReason: "cancelled_by_admin", completedAt: now, leaseOwner: null, leaseExpiresAt: null } },
    { new: true }
  ).lean();
  if (!job) throw new Error("إرسال الحملة غير موجود أو لم يعد قابلًا للإلغاء.");
  const result = await AdminCampaignPushRecipient.updateMany(
    { jobId: job._id, status: "pending" },
    { $set: { status: "skipped", resultCode: "job_cancelled", completedAt: now } }
  );
  if (result.modifiedCount) {
    await AdminCampaignPushJob.updateOne({ _id: job._id }, { $inc: { skippedCount: result.modifiedCount } });
  }
  return { id: idString(job._id), status: "cancelled" };
}

export async function recordAdministrativeCampaignPushClick({ jobId, userId, platform = "web", now = new Date() }) {
  assertObjectId(jobId, "push job ID");
  assertObjectId(userId, "user ID");
  const job = await AdminCampaignPushJob.findOne({
    _id: jobId,
    status: { $in: ["processing", "completed", "stopped", "cancelled"] }
  }).lean();
  if (!job || pushPlatform(job.placementKey) !== platform) return { recorded: false };
  const recipient = await AdminCampaignPushRecipient.findOne({
    jobId: job._id,
    userId,
    status: "accepted",
    clickedAt: null
  }).lean();
  if (!recipient) return { recorded: false };
  const campaign = await AdminCampaign.findById(job.campaignId).lean();
  if (!campaign) return { recorded: false };
  const subjectHash = administrativeCampaignUserSubjectHash(userId);
  const eventId = `push-click-${job._id}-${userId}`;
  try {
    await AdminCampaignEvent.create({
      eventId,
      dedupeKey: eventId,
      campaignId: job.campaignId,
      revisionId: job.revisionId,
      placementKey: job.placementKey || WEB_PUSH,
      eventType: "push_click",
      subjectHash,
      platform,
      occurredAt: now
    });
    await AdminCampaignPushRecipient.updateOne(
      { _id: recipient._id, clickedAt: null },
      { $set: { clickedAt: now } }
    );
    return { recorded: true };
  } catch (error) {
    if (error?.code === 11000) return { recorded: false, duplicate: true };
    throw error;
  }
}

export async function runAdministrativeCampaignPushWorkerOnce(now = new Date()) {
  if (workerRunning) return false;
  workerRunning = true;
  try {
    const leaseOwner = crypto.randomUUID();
    const job = await AdminCampaignPushJob.findOneAndUpdate(
      {
        $or: [
          { status: "scheduled", scheduledAt: { $lte: now } },
          { status: "processing", leaseExpiresAt: { $lte: now } }
        ]
      },
      {
        $set: {
          status: "processing",
          leaseOwner,
            leaseExpiresAt: new Date(now.getTime() + JOB_LEASE_MS),
            startedAt: now
          }
      },
      { new: true, sort: { scheduledAt: 1, createdAt: 1 } }
    ).lean();
    if (!job) return false;
    await processClaimedJob(job, now);
    return true;
  } finally {
    workerRunning = false;
  }
}

export function startAdministrativeCampaignPushWorker() {
  if (workerTimer) return workerTimer;
  const run = async () => {
    try {
      await runAdministrativeCampaignPushWorkerOnce();
    } catch (error) {
      console.error("Administrative campaign push worker iteration failed", {
        name: error?.name || "Error",
        message: error?.message || "Unknown error"
      });
    }
  };
  void run();
  workerTimer = setInterval(run, 10_000);
  workerTimer.unref?.();
  return workerTimer;
}

export function stopAdministrativeCampaignPushWorker() {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
}
