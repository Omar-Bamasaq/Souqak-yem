import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { startReplica } from "../testSupport/studioReplica.js";
import { ADMIN_CAMPAIGN_PLACEMENTS } from "../src/config/adminCampaigns.js";
import { getAdministrativeCampaignAnalyticsBreakdown } from "../src/services/adminCampaignAnalytics.js";
import User from "../src/models/User.js";
import AdminCampaign from "../src/models/AdminCampaign.js";
import AdminCampaignRevision from "../src/models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../src/models/AdminCampaignPlacement.js";
import AdminCampaignAttentionState from "../src/models/AdminCampaignAttentionState.js";
import AdminCampaignDeliveryReservation from "../src/models/AdminCampaignDeliveryReservation.js";
import AdminCampaignDeliveryState from "../src/models/AdminCampaignDeliveryState.js";
import AdminCampaignEvent from "../src/models/AdminCampaignEvent.js";
import AdminCampaignExperiment from "../src/models/AdminCampaignExperiment.js";
import AdminCampaignExperimentRevision from "../src/models/AdminCampaignExperimentRevision.js";
import AdminCampaignExperimentAssignment from "../src/models/AdminCampaignExperimentAssignment.js";
import AdminCampaignSequence from "../src/models/AdminCampaignSequence.js";
import AdminCampaignSequenceRevision from "../src/models/AdminCampaignSequenceRevision.js";
import AdminCampaignSequenceEnrollment from "../src/models/AdminCampaignSequenceEnrollment.js";
import AdminCampaignSequenceTrigger from "../src/models/AdminCampaignSequenceTrigger.js";
import AdminCampaignFrequencyState from "../src/models/AdminCampaignFrequencyState.js";
import {
  DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS
} from "../src/models/AdminCampaignAttentionSettings.js";
import {
  ensureAdministrativeCampaignPlacement
} from "../src/services/adminCampaignPlacements.js";
import {
  createAdministrativeCampaignRevision,
  publishAdministrativeCampaignRevision
} from "../src/services/adminCampaignRevisions.js";
import {
  activateAdministrativeCampaignExperiment,
  createAdministrativeCampaignExperimentDraft,
  createAdministrativeCampaignExperimentRevision,
  completeAdministrativeCampaignExperiment,
  decideAdministrativeCampaignExperiment,
  getAdministrativeCampaignExperimentReport,
  ensureAdministrativeCampaignExperimentAssignments
} from "../src/services/adminCampaignExperiments.js";
import {
  activateAdministrativeCampaignSequence,
  createAdministrativeCampaignSequence,
  createAdministrativeCampaignSequenceRevision,
  recordAdministrativeCampaignUserRegistration,
  getAdministrativeCampaignSequenceStats
} from "../src/services/adminCampaignSequences.js";
import {
  findEligibleAdministrativeCampaigns
} from "../src/services/adminCampaignEligibility.js";
import {
  reserveAdministrativeCampaignDelivery,
  recordAdministrativeCampaignDeliveryEvent
} from "../src/services/adminCampaignAttention.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;
const secretHash = (value) => crypto.createHash("sha256").update(value).digest("hex");

test("all Native display placements record impressions, clicks and dismissals exactly once", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 120_000
}, async (t) => {
  await startReplica(t, executable);
  await Promise.all([
    AdminCampaignAttentionState, AdminCampaignDeliveryReservation, AdminCampaignDeliveryState,
    AdminCampaignEvent, AdminCampaignFrequencyState
  ].map((model) => model.syncIndexes()));
  const now = new Date();
  const placements = ADMIN_CAMPAIGN_PLACEMENTS.filter(({ client, surface }) => client !== "web" && surface !== "push");
  assert.equal(placements.length, 13);
  for (const placement of placements) {
    const campaign = {
      _id: new mongoose.Types.ObjectId(), timezone: "Asia/Aden", type: placement.allowedTypes[0],
      startAt: new Date(now.getTime() - 60_000), endAt: new Date(now.getTime() + 60_000)
    };
    const revision = { _id: new mongoose.Types.ObjectId(), frequency: { mode: "once", maxCount: 1, hideAfterDismissal: true } };
    const subjectHash = secretHash(placement.key);
    const sessionHash = secretHash(placement.key + "-session");
    const input = {
      campaign, revision, placement, identity: { subjectType: "visitor", subjectHash, sessionHash },
      pageViewKey: secretHash(placement.key + "-page"), appVersion: "2.1.0",
      settings: DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS, now
    };
    const reservation = await reserveAdministrativeCampaignDelivery(input);
    assert.ok(reservation, placement.key);
    for (const eventType of ["impression", "click", "dismiss"]) {
      const event = {
        eventId: `${placement.key.replaceAll(".", "-")}-${eventType}`, eventType,
        campaignId: campaign._id, revisionId: revision._id, placementKey: placement.key,
        subjectHash, sessionHash, platform: "native", appVersion: "2.1.0"
      };
      const record = () => recordAdministrativeCampaignDeliveryEvent({ reservation, event, now, hideAfterDismissal: true });
      assert.equal((await record()).duplicate, false, `${placement.key}/${eventType}`);
      assert.equal((await record()).duplicate, true, `${placement.key}/${eventType} replay`);
    }
    assert.equal(await reserveAdministrativeCampaignDelivery({ ...input, pageViewKey: secretHash(placement.key + "-again") }), null, placement.key);
  }
  const rows = await getAdministrativeCampaignAnalyticsBreakdown({
    range: { from: new Date(now.getTime() - 1000), to: new Date(now.getTime() + 1000) },
    filters: { platform: "native" }, dimension: "placementKey"
  });
  assert.equal(rows.length, placements.length);
  for (const row of rows) assert.deepEqual([row.impressions, row.clicks, row.closes], [1, 1, 1], row.key);
});

test("campaign experiments and sequences persist assignment and impression progress in isolated MongoDB", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 120_000
}, async (t) => {
  await startReplica(t, executable);
  mongoose.set("autoIndex", false);

  const models = [
    User,
    AdminCampaign,
    AdminCampaignRevision,
    AdminCampaignPlacement,
    AdminCampaignAttentionState,
    AdminCampaignDeliveryReservation,
    AdminCampaignDeliveryState,
    AdminCampaignEvent,
    AdminCampaignExperiment,
    AdminCampaignExperimentRevision,
    AdminCampaignExperimentAssignment,
    AdminCampaignSequence,
    AdminCampaignSequenceRevision,
    AdminCampaignSequenceEnrollment,
    AdminCampaignSequenceTrigger,
    AdminCampaignFrequencyState
  ];
  await Promise.all(models.map((model) => model.syncIndexes()));

  const actorId = new mongoose.Types.ObjectId();
  const now = new Date();
  const placement = await ensureAdministrativeCampaignPlacement({
    key: "home.hero",
    channel: "web",
    surface: "home",
    client: "web",
    layout: "hero",
    allowedTypes: ["banner"],
    maxPerPage: 5,
    popupPolicy: "blocked",
    priorityRule: "priority_then_created",
    enabled: true,
    version: 1
  });
  const campaignWindow = {
    startAt: new Date(now.getTime() - 10 * 24 * 60 * 60_000),
    endAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000)
  };
  const campaign = await AdminCampaign.create({
    key: "ab-integration-campaign",
    name: "A/B integration campaign",
    type: "banner",
    ...campaignWindow,
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId
  });
  const revisionInput = (title) => ({
    content: { title, description: `${title} description` },
    design: { theme: "adaptive", layout: "hero" },
    cta: { label: "Open", url: "/services", kind: "internal" },
    links: [],
    mediaIds: [],
    placements: [placement.key],
    targeting: { audience: "all", categoryIds: [], platforms: ["web"] },
    frequency: { mode: "always" },
    schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
  });
  const controlRevision = await createAdministrativeCampaignRevision({
    campaignId: campaign._id,
    actorId,
    revision: revisionInput("Control variant")
  });
  await publishAdministrativeCampaignRevision({
    campaignId: campaign._id,
    revisionId: controlRevision._id,
    actorId
  });
  const treatmentRevision = await createAdministrativeCampaignRevision({
    campaignId: campaign._id,
    actorId,
    revision: revisionInput("Treatment variant")
  });
  await publishAdministrativeCampaignRevision({
    campaignId: campaign._id,
    revisionId: treatmentRevision._id,
    actorId
  });

  const experiment = await createAdministrativeCampaignExperimentDraft({
    campaignId: campaign._id,
    name: "Integration A/B",
    actorId
  });
  const experimentRevision = await createAdministrativeCampaignExperimentRevision({
    experimentId: experiment._id,
    actorId,
    variants: [
      { key: "control", label: "Control", revisionId: controlRevision._id, allocation: 50 },
      { key: "treatment", label: "Treatment", revisionId: treatmentRevision._id, allocation: 50 }
    ],
    primaryMetric: "unique_ctr",
    minimumUniqueViewers: 20,
    durationDays: 7
  });
  const runStart = new Date(now.getTime() - 8 * 24 * 60 * 60_000);
  await activateAdministrativeCampaignExperiment({
    experimentId: experiment._id,
    actorId,
    now: runStart
  });

  const assignmentPairs = [{
    experiment: { _id: experiment._id },
    experimentRevision: { _id: experimentRevision._id, variants: experimentRevision.variants }
  }];
  const identity = secretHash("experiment-stable-subject");
  const firstAssignment = await ensureAdministrativeCampaignExperimentAssignments({
    pairs: assignmentPairs,
    subjectHash: identity,
    now
  });
  const secondAssignment = await ensureAdministrativeCampaignExperimentAssignments({
    pairs: assignmentPairs,
    subjectHash: identity,
    now: new Date(now.getTime() + 1_000)
  });
  assert.equal(firstAssignment[0].variantKey, secondAssignment[0].variantKey);
  assert.equal(await AdminCampaignExperimentAssignment.countDocuments({ experimentId: experiment._id }), 1);

  const experimentSubjectHash = secretHash("ab-eligible-subject");
  const experimentSessionHash = secretHash("ab-session");
  const experimentPageHash = secretHash("ab-page");
  const experimentNow = new Date(runStart.getTime() + 24 * 60 * 60_000);
  const eligibleVariants = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: false,
    appVersion: "1.0.0",
    subjectHash: experimentSubjectHash,
    now: experimentNow
  });
  const experimentCandidate = eligibleVariants.campaigns.find(({ campaign: item }) => String(item._id) === String(campaign._id));
  assert.ok(experimentCandidate?.experiment);
  const refreshedVariant = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: false,
    appVersion: "1.0.0",
    subjectHash: experimentSubjectHash,
    now: experimentNow
  });
  assert.equal(
    String(refreshedVariant.campaigns.find(({ campaign: item }) => String(item._id) === String(campaign._id)).revision._id),
    String(experimentCandidate.revision._id)
  );
  const experimentReservation = await reserveAdministrativeCampaignDelivery({
    campaign: experimentCandidate.campaign,
    revision: experimentCandidate.revision,
    placement,
    identity: { subjectType: "visitor", subjectHash: experimentSubjectHash, sessionHash: experimentSessionHash },
    pageViewKey: experimentPageHash,
    appVersion: "1.0.0",
    experiment: experimentCandidate.experiment,
    settings: DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS,
    now: experimentNow
  });
  await recordAdministrativeCampaignDeliveryEvent({
    reservation: experimentReservation,
    now: experimentNow,
    event: {
      eventId: "ab-delivery-impression",
      campaignId: experimentCandidate.campaign._id,
      revisionId: experimentCandidate.revision._id,
      placementKey: placement.key,
      eventType: "impression",
      subjectHash: experimentSubjectHash,
      sessionHash: experimentSessionHash,
      platform: "web",
      appVersion: "1.0.0",
      categoryId: null,
      cityId: null,
      governorateId: null,
      requestId: "ab-test",
      experimentVariant: "client-forged"
    }
  });
  const clickResult = await recordAdministrativeCampaignDeliveryEvent({
    reservation: experimentReservation,
    now: experimentNow,
    event: {
      eventId: "ab-delivery-click",
      campaignId: experimentCandidate.campaign._id,
      revisionId: experimentCandidate.revision._id,
      placementKey: placement.key,
      eventType: "click",
      subjectHash: experimentSubjectHash,
      sessionHash: experimentSessionHash,
      platform: "web",
      appVersion: "1.0.0",
      categoryId: null,
      cityId: null,
      governorateId: null,
      requestId: "ab-test",
      experimentVariant: "client-forged"
    }
  });
  assert.equal(clickResult.event.experimentVariant, experimentCandidate.experiment.variantKey);
  assert.equal(String(clickResult.event.experimentRevisionId), String(experimentRevision._id));

  for (const [variantKey, revisionId, clickCount] of [
    ["control", controlRevision._id, 8],
    ["treatment", treatmentRevision._id, 20]
  ]) {
    for (let index = 0; index < 40; index += 1) {
      const subjectHash = secretHash(`${variantKey}:subject:${index}`);
      const fields = {
        campaignId: campaign._id,
        revisionId,
        placementKey: placement.key,
        subjectHash,
        sessionHash: secretHash(`${variantKey}:session:${index}`),
        platform: "web",
        appVersion: "1.0.0",
        categoryId: null,
        cityId: null,
        governorateId: null,
        occurredAt: new Date(runStart.getTime() + (index + 1) * 1_000),
        experimentId: experiment._id,
        experimentRevisionId: experimentRevision._id,
        experimentVariant: variantKey
      };
      await AdminCampaignEvent.create({
        ...fields,
        eventId: `view-${variantKey}-${index}`,
        eventType: "unique_view"
      });
      if (index < clickCount) {
        await AdminCampaignEvent.create({
          ...fields,
          eventId: `click-${variantKey}-${index}`,
          eventType: "click"
        });
      }
    }
  }
  const reportNow = new Date(runStart.getTime() + 8 * 24 * 60 * 60_000);
  await completeAdministrativeCampaignExperiment({ experimentId: experiment._id, actorId, now: reportNow });
  const report = await getAdministrativeCampaignExperimentReport({ experimentId: experiment._id, now: reportNow });
  assert.equal(report.comparison.decisionStatus, "significant");
  assert.equal(report.comparison.leaderVariantKey, "treatment");
  const control = report.variants.find(({ key }) => key === "control");
  const treatment = report.variants.find(({ key }) => key === "treatment");
  assert.equal(control.uniqueViewers, 40 + Number(experimentCandidate.experiment.variantKey === "control"));
  assert.equal(control.uniqueClickers, 8 + Number(experimentCandidate.experiment.variantKey === "control"));
  assert.equal(treatment.uniqueViewers, 40 + Number(experimentCandidate.experiment.variantKey === "treatment"));
  assert.equal(treatment.uniqueClickers, 20 + Number(experimentCandidate.experiment.variantKey === "treatment"));
  const decision = await decideAdministrativeCampaignExperiment({
    experimentId: experiment._id,
    actorId,
    winnerVariantKey: "treatment",
    reason: "The predeclared metric reached the required significant result.",
    now: reportNow
  });
  assert.equal(String(decision.winnerVariantKey), "treatment");
  assert.equal(String((await AdminCampaign.findById(campaign._id).lean()).currentRevisionId), String(treatmentRevision._id));
  await decideAdministrativeCampaignExperiment({
    experimentId: experiment._id,
    actorId,
    winnerVariantKey: "treatment",
    reason: "The predeclared metric reached the required significant result.",
    now: reportNow
  });

  const sequence = await createAdministrativeCampaignSequence({
    key: "onboarding-integration",
    name: "Onboarding integration",
    priority: 200,
    actorId
  });
  const sequenceCampaigns = [];
  for (let index = 0; index < 2; index += 1) {
    const sequenceCampaign = await AdminCampaign.create({
      key: `onboarding-step-${index + 1}`,
      name: `Onboarding step ${index + 1}`,
      type: "banner",
      ...campaignWindow,
      timezone: "Asia/Aden",
      ownerId: actorId,
      createdBy: actorId,
      updatedBy: actorId
    });
    const revision = await createAdministrativeCampaignRevision({
      campaignId: sequenceCampaign._id,
      actorId,
      revision: {
        ...revisionInput(`Onboarding title ${index + 1}`),
        sequenceId: sequence._id
      }
    });
    await publishAdministrativeCampaignRevision({
      campaignId: sequenceCampaign._id,
      revisionId: revision._id,
      actorId
    });
    sequenceCampaigns.push({ campaign: sequenceCampaign, revision });
  }
  const sequenceRevision = await createAdministrativeCampaignSequenceRevision({
    sequenceId: sequence._id,
    actorId,
    entryEvent: "user_registered",
    exitGoal: "none",
    expiresAfterDays: 20,
    steps: sequenceCampaigns.map(({ campaign: stepCampaign, revision }, index) => ({
      key: `step-${index + 1}`,
      title: `Onboarding step ${index + 1}`,
      campaignId: stepCampaign._id,
      campaignRevisionId: revision._id,
      placementKey: placement.key,
      waitMs: index === 0 ? 0 : 3 * 24 * 60 * 60_000,
      condition: "always",
      onConditionFalse: "skip"
    }))
  });
  await activateAdministrativeCampaignSequence({ sequenceId: sequence._id, actorId, now });

  const user = await User.create({
    name: "Sequence integration user",
    email: "sequence-integration@example.invalid",
    password: "local-only-password",
    role: "user"
  });
  const entryEventId = `user-registered:${user._id}`;
  await Promise.all([
    recordAdministrativeCampaignUserRegistration({ userId: user._id, eventId: entryEventId, now }),
    recordAdministrativeCampaignUserRegistration({ userId: user._id, eventId: entryEventId, now })
  ]);
  assert.equal(await AdminCampaignSequenceTrigger.countDocuments({ eventId: entryEventId }), 1);
  assert.equal(await AdminCampaignSequenceEnrollment.countDocuments({ sequenceId: sequence._id, userId: user._id }), 1);

  const sequenceSubjectHash = secretHash(`user:${user._id}`);
  const sequenceSessionHash = secretHash("sequence-session");
  const firstPageHash = secretHash("sequence-page-1");
  const eligible = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: true,
    userId: user._id,
    appVersion: "1.0.0",
    subjectHash: sequenceSubjectHash,
    now
  });
  const firstStep = eligible.campaigns.find(({ campaign: item }) => String(item._id) === String(sequenceCampaigns[0].campaign._id));
  assert.ok(firstStep?.sequence);
  const identityContext = { subjectType: "user", subjectHash: sequenceSubjectHash, sessionHash: sequenceSessionHash };
  const reservation = await reserveAdministrativeCampaignDelivery({
    campaign: firstStep.campaign,
    revision: firstStep.revision,
    placement,
    identity: identityContext,
    pageViewKey: firstPageHash,
    appVersion: "1.0.0",
    sequence: firstStep.sequence,
    settings: DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS,
    now
  });
  assert.ok(reservation);
  await recordAdministrativeCampaignDeliveryEvent({
    reservation,
    now,
    event: {
      eventId: "sequence-image-error",
      campaignId: firstStep.campaign._id,
      revisionId: firstStep.revision._id,
      placementKey: placement.key,
      eventType: "error",
      subjectHash: sequenceSubjectHash,
      sessionHash: sequenceSessionHash,
      platform: "web",
      appVersion: "1.0.0",
      categoryId: null,
      cityId: null,
      governorateId: null,
      requestId: "sequence-test"
    }
  });
  let enrollment = await AdminCampaignSequenceEnrollment.findOne({ sequenceId: sequence._id, userId: user._id }).lean();
  assert.equal(enrollment.currentStepIndex, 0, "an image error must not advance a sequence");
  assert.equal(enrollment.pendingReservationId, null);

  const retryPageHash = secretHash("sequence-page-2");
  const retryCandidates = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: true,
    userId: user._id,
    appVersion: "1.0.0",
    subjectHash: sequenceSubjectHash,
    now
  });
  const retryStep = retryCandidates.campaigns.find(({ campaign: item }) => String(item._id) === String(sequenceCampaigns[0].campaign._id));
  const retryReservation = await reserveAdministrativeCampaignDelivery({
    campaign: retryStep.campaign,
    revision: retryStep.revision,
    placement,
    identity: identityContext,
    pageViewKey: retryPageHash,
    appVersion: "1.0.0",
    sequence: retryStep.sequence,
    settings: DEFAULT_ADMIN_CAMPAIGN_ATTENTION_SETTINGS,
    now
  });
  await recordAdministrativeCampaignDeliveryEvent({
    reservation: retryReservation,
    now,
    event: {
      eventId: "sequence-first-impression",
      campaignId: retryStep.campaign._id,
      revisionId: retryStep.revision._id,
      placementKey: placement.key,
      eventType: "impression",
      subjectHash: sequenceSubjectHash,
      sessionHash: sequenceSessionHash,
      platform: "web",
      appVersion: "1.0.0",
      categoryId: null,
      cityId: null,
      governorateId: null,
      requestId: "sequence-test"
    }
  });
  enrollment = await AdminCampaignSequenceEnrollment.findOne({ sequenceId: sequence._id, userId: user._id }).lean();
  assert.equal(enrollment.currentStepIndex, 1);
  assert.equal(enrollment.nextStepAt.getTime(), now.getTime() + 3 * 24 * 60 * 60_000);
  assert.equal(enrollment.stepHistory.filter(({ outcome }) => outcome === "impressed").length, 1);

  const beforeDelay = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: true,
    userId: user._id,
    appVersion: "1.0.0",
    subjectHash: sequenceSubjectHash,
    now: new Date(now.getTime() + 2 * 24 * 60 * 60_000)
  });
  assert.equal(beforeDelay.campaigns.some(({ campaign: item }) => String(item._id) === String(sequenceCampaigns[1].campaign._id)), false);
  const afterDelay = await findEligibleAdministrativeCampaigns({
    placementKey: placement.key,
    platform: "web",
    authenticated: true,
    userId: user._id,
    appVersion: "1.0.0",
    subjectHash: sequenceSubjectHash,
    now: new Date(now.getTime() + 4 * 24 * 60 * 60_000)
  });
  const secondStep = afterDelay.campaigns.find(({ campaign: item }) => String(item._id) === String(sequenceCampaigns[1].campaign._id));
  assert.equal(secondStep?.sequence?.stepKey, sequenceRevision.steps[1].key);
  const sequenceStats = await getAdministrativeCampaignSequenceStats(sequence._id);
  assert.equal(sequenceStats.enrollmentCounts.active, 1);
  assert.equal(sequenceStats.stepCounts.find(({ _id }) => _id === "step-1").impressed, 1);
});
