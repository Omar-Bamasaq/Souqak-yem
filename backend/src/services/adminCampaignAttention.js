import crypto from "crypto";
import mongoose from "mongoose";
import AdminCampaignAttentionSettings, {
  DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS
} from "../models/AdminCampaignAttentionSettings.js";
import AdminCampaignAttentionState from "../models/AdminCampaignAttentionState.js";
import AdminCampaignDeliveryReservation from "../models/AdminCampaignDeliveryReservation.js";
import AdminCampaignDeliveryState from "../models/AdminCampaignDeliveryState.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import AdminCampaignFrequencyState from "../models/AdminCampaignFrequencyState.js";
import AdminCampaignSequenceEnrollment from "../models/AdminCampaignSequenceEnrollment.js";
import { advanceAdministrativeCampaignSequenceOnImpression } from "./adminCampaignSequences.js";
import { getAdministrativeCampaignFrequencyBucket } from "../utils/adminCampaignFrequency.js";
import { getAdministrativeCampaignPeriodKey } from "../utils/adminCampaignSchedule.js";

const RESERVATION_TTL_MS = 5 * 60_000;
const RETENTION_MS = 31 * 24 * 60 * 60_000;

class ReservationConflict extends Error {}

function opaqueKey(prefix, values) {
  return `${prefix}:${crypto.createHash("sha256").update(values.join("|")).digest("hex")}`;
}

function sameObjectId(left, right) {
  return String(left) === String(right);
}

function getDefaultedSettings(settings) {
  return { ...DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS, ...(settings || {}) };
}

export async function getAdministrativeCampaignAttentionSettings() {
  const settings = await AdminCampaignAttentionSettings.findOne({ key: "global" }).lean();
  return getDefaultedSettings(settings);
}

export async function updateAdministrativeCampaignAttentionSettings({ actorId, updates }) {
  if (!mongoose.isObjectIdOrHexString(actorId)) throw new Error("Invalid actor ID");
  const allowedFields = Object.keys(DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS);
  if (!updates || Object.keys(updates).some((key) => !allowedFields.includes(key))) {
    throw new Error("Unsupported campaign attention setting");
  }
  const settings = await AdminCampaignAttentionSettings.findOneAndUpdate(
    { key: "global" },
    { $set: { ...updates, updatedBy: actorId }, $setOnInsert: { key: "global" } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  return getDefaultedSettings(settings);
}

async function ensureFrequencyState({ key, campaign, revision, identity, bucket, now, session }) {
  return AdminCampaignFrequencyState.findOneAndUpdate(
    { key },
    {
      $setOnInsert: {
        key,
        campaignId: campaign._id,
        revisionId: revision._id,
        subjectType: identity.subjectType,
        subjectKey: identity.subjectHash,
        mode: bucket.mode,
        periodKey: bucket.periodKey,
        shownCount: 0,
        pendingCount: 0,
        lastShownAt: null,
        lastDismissedAt: null,
        expiresAt: new Date(now.getTime() + RETENTION_MS)
      },
      $max: {
        cleanupAt: new Date(Math.max(now.getTime(), campaign.endAt.getTime()) + RETENTION_MS)
      }
    },
    { new: true, upsert: true, session, setDefaultsOnInsert: true }
  );
}

async function ensureAttentionState({ key, identity, scope, periodKey, now, session }) {
  return AdminCampaignAttentionState.findOneAndUpdate(
    { key },
    {
      $setOnInsert: {
        key,
        subjectType: identity.subjectType,
        subjectKey: identity.subjectHash,
        scope,
        periodKey,
        shownCount: 0,
        pendingCount: 0,
        shownCampaignIds: [],
        expiresAt: new Date(now.getTime() + RETENTION_MS),
        cleanupAt: new Date(now.getTime() + RETENTION_MS)
      }
    },
    { new: true, upsert: true, session, setDefaultsOnInsert: true }
  );
}

async function decrementReservationCounters(reservation, session) {
  if (reservation.frequencyStateKey) {
    await AdminCampaignFrequencyState.updateOne(
      { key: reservation.frequencyStateKey, pendingCount: { $gt: 0 } },
      { $inc: { pendingCount: -1 } },
      { session }
    );
  }
  for (const key of reservation.attentionStateKeys || []) {
    await AdminCampaignAttentionState.updateOne(
      { key, pendingCount: { $gt: 0 } },
      { $inc: { pendingCount: -1 } },
      { session }
    );
  }
}

async function expireReservation(reservationId, now) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const reservation = await AdminCampaignDeliveryReservation.findOneAndUpdate(
        { reservationId, status: "pending", expiresAt: { $lte: now } },
        { $set: { status: "expired", cleanupAt: new Date(now.getTime() + RETENTION_MS) } },
        { new: false, session }
      ).lean();
      if (reservation) {
        await decrementReservationCounters(reservation, session);
        if (reservation.sequenceEnrollmentId) {
          await AdminCampaignSequenceEnrollment.updateOne(
            { _id: reservation.sequenceEnrollmentId, pendingReservationId: reservationId },
            { $set: { pendingReservationId: null, pendingReservationExpiresAt: null } },
            { session }
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }
}

export async function expireStaleAdministrativeCampaignReservations(subjectHash, now = new Date()) {
  for (let round = 0; round < 5; round += 1) {
    const reservations = await AdminCampaignDeliveryReservation.find({
      subjectKey: subjectHash,
      status: "pending",
      expiresAt: { $lte: now }
    })
      .select("reservationId")
      .sort({ expiresAt: 1 })
      .limit(100)
      .lean();
    if (reservations.length === 0) return;
    for (const reservation of reservations) {
      await expireReservation(reservation.reservationId, now);
    }
  }
}

function getAttentionRequirements({ campaign, placement, identity, pageViewKey, settings, now }) {
  const requirements = [{
    scope: "page",
    periodKey: pageViewKey,
    limit: settings.maxCampaignsPerPage,
    key: opaqueKey("page", [identity.subjectHash, pageViewKey]),
    expiresAt: new Date(now.getTime() + RETENTION_MS)
  }];
  if (placement.popupPolicy === "single") {
    const localDate = getAdministrativeCampaignPeriodKey("daily", now, "Asia/Aden");
    requirements.push({
      scope: "daily_popup",
      periodKey: localDate,
      limit: settings.maxPopupsPerDay,
      key: opaqueKey("popup-day", [identity.subjectHash, localDate]),
      expiresAt: new Date(now.getTime() + RETENTION_MS)
    });
    requirements.push({
      scope: "session_popup",
      periodKey: identity.sessionHash,
      limit: settings.maxPopupsPerSession,
      key: opaqueKey("popup-session", [identity.subjectHash, identity.sessionHash]),
      expiresAt: new Date(now.getTime() + RETENTION_MS)
    });
  }
  return requirements;
}

export async function reserveAdministrativeCampaignDelivery({
  campaign,
  revision,
  placement,
  identity,
  pageViewKey,
  appVersion,
  experiment = null,
  sequence = null,
  now = new Date(),
  settings: suppliedSettings
}) {
  if (!mongoose.isObjectIdOrHexString(campaign?._id)
    || !mongoose.isObjectIdOrHexString(revision?._id)
    || !identity?.subjectHash || !identity?.sessionHash || !pageViewKey) {
    throw new Error("Campaign delivery reservation context is invalid");
  }
  await expireStaleAdministrativeCampaignReservations(identity.subjectHash, now);
  const settings = getDefaultedSettings(suppliedSettings || await getAdministrativeCampaignAttentionSettings());
  const existing = await AdminCampaignDeliveryReservation.findOne({
    campaignId: campaign._id,
    subjectKey: identity.subjectHash,
    pageViewKey,
    status: "pending"
  }).lean();
  if (existing && sameObjectId(existing.revisionId, revision._id) && existing.expiresAt > now) {
    return existing;
  }
  if (existing) await releaseAdministrativeCampaignReservation(existing.reservationId, now);

  const timezone = revision.schedule?.timezone || "Asia/Aden";
  const bucket = getAdministrativeCampaignFrequencyBucket({
    frequency: revision.frequency,
    campaignId: campaign._id,
    revisionId: revision._id,
    appVersion,
    sessionHash: identity.sessionHash,
    now,
    timezone
  });
  if (!bucket) return null;

  const frequencyStateKey = bucket.mode === "always"
    ? null
    : opaqueKey("frequency", [
      identity.subjectHash,
      String(campaign._id),
      bucket.mode,
      bucket.periodKey
    ]);
  const attentionRequirements = getAttentionRequirements({
    campaign,
    placement,
    identity,
    pageViewKey,
    settings,
    now
  });
  if (attentionRequirements.some(({ limit }) => limit < 1)) return null;

  const reservationId = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
  const cleanupAt = new Date(expiresAt.getTime() + RETENTION_MS);
  const session = await mongoose.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const pending = await AdminCampaignDeliveryReservation.findOne({
        campaignId: campaign._id,
        subjectKey: identity.subjectHash,
        pageViewKey,
        status: "pending",
        expiresAt: { $gt: now }
      }).session(session).lean();
      if (pending) {
        result = sameObjectId(pending.revisionId, revision._id) ? pending : null;
        if (!result) throw new ReservationConflict("Campaign delivery reservation changed concurrently");
        return;
      }

      const deliveryState = await AdminCampaignDeliveryState.findOne({
        campaignId: campaign._id,
        subjectType: identity.subjectType,
        subjectKey: identity.subjectHash
      }).session(session).lean();
      if (revision.frequency?.hideAfterDismissal
        && deliveryState?.lastDismissedAt
        && sameObjectId(deliveryState.revisionId, revision._id)) {
        return;
      }

      let frequencyState = null;
      if (frequencyStateKey) {
        frequencyState = await ensureFrequencyState({
          key: frequencyStateKey,
          campaign,
          revision,
          identity,
          bucket,
          now,
          session
        });
        const frequencyFilter = { key: frequencyStateKey };
        if (bucket.mode === "cooldown") {
          frequencyFilter.pendingCount = 0;
          frequencyFilter.$or = [
            { lastShownAt: null },
            { lastShownAt: { $lte: new Date(now.getTime() - bucket.cooldownMs) } }
          ];
        } else {
          frequencyFilter.$expr = {
            $lt: [
              { $add: [{ $ifNull: ["$shownCount", 0] }, { $ifNull: ["$pendingCount", 0] }] },
              bucket.maxCount
            ]
          };
        }
        const reserved = await AdminCampaignFrequencyState.findOneAndUpdate(
          frequencyFilter,
          { $inc: { pendingCount: 1 } },
          { new: true, session }
        ).lean();
        if (!reserved) return;
      }

      const attentionKeys = [];
      for (const requirement of attentionRequirements) {
        const state = await ensureAttentionState({
          key: requirement.key,
          identity,
          scope: requirement.scope,
          periodKey: requirement.periodKey,
          now,
          session
        });
        if (requirement.scope === "page"
          && state.shownCampaignIds.some((id) => sameObjectId(id, campaign._id))) {
          throw new ReservationConflict("Campaign was already shown on this page");
        }
        if (requirement.scope === "session_popup" && settings.minPopupIntervalMinutes > 0
          && state.lastShownAt
          && now.getTime() - new Date(state.lastShownAt).getTime() < settings.minPopupIntervalMinutes * 60_000) {
          throw new ReservationConflict("Popup interval limit was reached");
        }
        const updated = await AdminCampaignAttentionState.findOneAndUpdate(
          {
            key: requirement.key,
            $expr: {
              $lt: [
                { $add: [{ $ifNull: ["$shownCount", 0] }, { $ifNull: ["$pendingCount", 0] }] },
                requirement.limit
              ]
            }
          },
          { $inc: { pendingCount: 1 } },
          { new: true, session }
        ).lean();
        if (!updated) {
          throw new ReservationConflict("Campaign attention limit was reached concurrently");
        }
        attentionKeys.push(requirement.key);
      }

      if (sequence?.enrollmentId) {
        const enrollmentReservation = await AdminCampaignSequenceEnrollment.updateOne(
          {
            _id: sequence.enrollmentId,
            status: "active",
            currentStepIndex: sequence.stepIndex,
            nextStepAt: { $lte: now },
            expiresAt: { $gt: now },
            pendingReservationId: null
          },
          {
            $set: {
              pendingReservationId: reservationId,
              pendingReservationExpiresAt: expiresAt
            }
          },
          { session }
        );
        if (enrollmentReservation.modifiedCount !== 1) {
          throw new ReservationConflict("Campaign sequence step is no longer available");
        }
      }

      const [created] = await AdminCampaignDeliveryReservation.create([{
        reservationId,
        campaignId: campaign._id,
        revisionId: revision._id,
        placementKey: placement.key,
        subjectType: identity.subjectType,
        subjectKey: identity.subjectHash,
        sessionKey: identity.sessionHash,
        pageViewKey,
        experimentId: experiment?.id || null,
        experimentRevisionId: experiment?.revisionId || null,
        experimentVariant: experiment?.variantKey || null,
        sequenceEnrollmentId: sequence?.enrollmentId || null,
        sequenceStepKey: sequence?.stepKey || null,
        frequencyStateKey,
        attentionStateKeys: attentionKeys,
        appVersion: appVersion || null,
        status: "pending",
        expiresAt,
        cleanupAt
      }], { session });
      result = created.toObject();
    });
    return result;
  } catch (error) {
    if (error?.code === 11000 || error instanceof ReservationConflict) {
      const pending = await AdminCampaignDeliveryReservation.findOne({
        campaignId: campaign._id,
        subjectKey: identity.subjectHash,
        pageViewKey,
        status: "pending",
        expiresAt: { $gt: now }
      }).lean();
      if (pending && sameObjectId(pending.revisionId, revision._id)) return pending;
      if (error instanceof ReservationConflict) return null;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function releaseAdministrativeCampaignReservation(reservationId, now = new Date()) {
  const session = await mongoose.startSession();
  try {
    let released = false;
    await session.withTransaction(async () => {
      const reservation = await AdminCampaignDeliveryReservation.findOneAndUpdate(
        { reservationId, status: "pending" },
        {
          $set: {
            status: "released",
            cleanupAt: new Date(now.getTime() + RETENTION_MS)
          }
        },
        { new: false, session }
      ).lean();
      if (!reservation) return;
      await decrementReservationCounters(reservation, session);
      if (reservation.sequenceEnrollmentId) {
        await AdminCampaignSequenceEnrollment.updateOne(
          { _id: reservation.sequenceEnrollmentId, pendingReservationId: reservationId },
          { $set: { pendingReservationId: null, pendingReservationExpiresAt: null } },
          { session }
        );
      }
      released = true;
    });
    return released;
  } finally {
    await session.endSession();
  }
}

export async function recordAdministrativeCampaignDeliveryEvent({
  reservation,
  event,
  hideAfterDismissal = false,
  now = new Date()
}) {
  const dedupeKey = event.eventType === "impression"
    ? `reservation:${reservation.reservationId}:impression`
    : `reservation:${reservation.reservationId}:${event.eventType}:${event.eventId}`;
  const priorEvent = await AdminCampaignEvent.findOne({ dedupeKey }).lean();
  if (priorEvent) return { event: priorEvent, duplicate: true };
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const currentReservation = await AdminCampaignDeliveryReservation.findOne({
        reservationId: reservation.reservationId
      }).session(session).lean();
      if (!currentReservation) throw new Error("Campaign delivery reservation is unavailable");

      if (event.eventType === "impression") {
        if (currentReservation.status !== "pending" || currentReservation.expiresAt <= now) {
          throw new Error("Campaign delivery reservation has expired");
        }
        const changed = await AdminCampaignDeliveryReservation.updateOne(
          { reservationId: reservation.reservationId, status: "pending", expiresAt: { $gt: now } },
          { $set: { status: "shown", shownAt: now } },
          { session }
        );
        if (changed.modifiedCount !== 1) throw new Error("Campaign delivery reservation changed concurrently");
        if (currentReservation.frequencyStateKey) {
          const frequencyState = await AdminCampaignFrequencyState.findOneAndUpdate(
            { key: currentReservation.frequencyStateKey, pendingCount: { $gt: 0 } },
            { $inc: { pendingCount: -1, shownCount: 1 }, $set: { lastShownAt: now } },
            { new: true, session }
          ).lean();
          if (!frequencyState) throw new Error("Campaign frequency reservation is inconsistent");
        }
        for (const key of currentReservation.attentionStateKeys) {
          const state = await AdminCampaignAttentionState.findOne({ key }).session(session).lean();
          const update = {
            $inc: { pendingCount: -1, shownCount: 1 },
            $set: { lastShownAt: now }
          };
          if (state?.scope === "page") {
            update.$addToSet = { shownCampaignIds: currentReservation.campaignId };
          }
          const changedState = await AdminCampaignAttentionState.updateOne(
            { key, pendingCount: { $gt: 0 } },
            update,
            { session }
          );
          if (changedState.modifiedCount !== 1) throw new Error("Campaign attention reservation is inconsistent");
        }
        await AdminCampaignDeliveryState.findOneAndUpdate(
          {
            campaignId: currentReservation.campaignId,
            subjectType: currentReservation.subjectType,
            subjectKey: currentReservation.subjectKey
          },
          {
            $set: {
              revisionId: currentReservation.revisionId,
              sessionKey: currentReservation.sessionKey,
              appVersion: currentReservation.appVersion,
              lastShownAt: now,
              expiresAt: new Date(now.getTime() + RETENTION_MS)
            },
            $inc: { shownCount: 1 },
            $setOnInsert: {
              campaignId: currentReservation.campaignId,
              subjectType: currentReservation.subjectType,
              subjectKey: currentReservation.subjectKey
            }
          },
          { new: true, upsert: true, runValidators: true, session }
        );
      } else if (["error", "suppressed"].includes(event.eventType)) {
        if (currentReservation.status === "pending") {
          const changed = await AdminCampaignDeliveryReservation.updateOne(
            { reservationId: reservation.reservationId, status: "pending" },
            { $set: { status: "released", cleanupAt: new Date(now.getTime() + RETENTION_MS) } },
            { session }
          );
          if (changed.modifiedCount === 1) {
            await decrementReservationCounters(currentReservation, session);
            if (currentReservation.sequenceEnrollmentId) {
              await AdminCampaignSequenceEnrollment.updateOne(
                {
                  _id: currentReservation.sequenceEnrollmentId,
                  pendingReservationId: currentReservation.reservationId
                },
                { $set: { pendingReservationId: null, pendingReservationExpiresAt: null } },
                { session }
              );
            }
          }
        }
      } else if (currentReservation.status !== "shown") {
        throw new Error("Campaign must be shown before this event can be recorded");
      }

      if (["close", "dismiss"].includes(event.eventType)) {
        await AdminCampaignDeliveryState.updateOne(
          {
            campaignId: currentReservation.campaignId,
            subjectType: currentReservation.subjectType,
            subjectKey: currentReservation.subjectKey,
            revisionId: currentReservation.revisionId
          },
          { $set: { lastDismissedAt: now } },
          { session }
        );
        if (hideAfterDismissal && currentReservation.frequencyStateKey) {
          await AdminCampaignFrequencyState.updateOne(
            { key: currentReservation.frequencyStateKey },
            { $set: { lastDismissedAt: now } },
            { session }
          );
        }
      }

      const [createdEvent] = await AdminCampaignEvent.create([{
        ...event,
        experimentId: currentReservation.experimentId || null,
        experimentRevisionId: currentReservation.experimentRevisionId || null,
        experimentVariant: currentReservation.experimentVariant || null,
        occurredAt: now,
        dedupeKey
      }], { session });
      if (event.eventType === "impression") {
        const uniqueDedupeKey = `unique-view:${event.subjectHash}:${String(event.campaignId)}:${String(event.revisionId)}:${event.placementKey}`;
        const priorUniqueView = await AdminCampaignEvent.findOne({ dedupeKey: uniqueDedupeKey }).session(session).lean();
        if (!priorUniqueView) {
          await AdminCampaignEvent.create([{
            eventId: `unique_${crypto.createHash("sha256").update(event.eventId).digest("hex")}`,
            campaignId: event.campaignId,
            revisionId: event.revisionId,
            placementKey: event.placementKey,
            eventType: "unique_view",
            subjectHash: event.subjectHash,
            sessionHash: event.sessionHash,
            platform: event.platform,
            appVersion: event.appVersion,
            categoryId: event.categoryId,
            cityId: event.cityId,
            governorateId: event.governorateId,
            occurredAt: now,
            requestId: event.requestId,
            experimentId: currentReservation.experimentId || null,
            experimentRevisionId: currentReservation.experimentRevisionId || null,
            experimentVariant: currentReservation.experimentVariant || null,
            dedupeKey: uniqueDedupeKey
          }], { session });
        }
        await advanceAdministrativeCampaignSequenceOnImpression({
          reservation: currentReservation,
          session,
          now
        });
      }
      created = createdEvent.toObject();
    });
    return { event: created, duplicate: false };
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await AdminCampaignEvent.findOne({ dedupeKey }).lean();
      if (existing) return { event: existing, duplicate: true };
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
