import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startReplica } from "../testSupport/studioReplica.js";
import AdminCampaign from "../src/models/AdminCampaign.js";
import AdminCampaignRevision from "../src/models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../src/models/AdminCampaignPlacement.js";
import AdminCampaignDeliveryState from "../src/models/AdminCampaignDeliveryState.js";
import AdminCampaignEvent from "../src/models/AdminCampaignEvent.js";
import AdminCampaignExperiment from "../src/models/AdminCampaignExperiment.js";
import AdminCampaignExperimentRevision from "../src/models/AdminCampaignExperimentRevision.js";
import AdminCampaignSequence from "../src/models/AdminCampaignSequence.js";
import AdminCampaignSequenceRevision from "../src/models/AdminCampaignSequenceRevision.js";
import AdminCampaignMedia from "../src/models/AdminCampaignMedia.js";
import {
  createAdministrativeCampaignRevision,
  publishAdministrativeCampaignRevision,
  restoreAdministrativeCampaignRevision,
  updateAdministrativeCampaignDraftRevision
} from "../src/services/adminCampaignRevisions.js";
import {
  activateScheduledAdministrativeCampaigns,
  expireAdministrativeCampaigns,
  resumeAdministrativeCampaignAfterEmergency,
  stopAdministrativeCampaignEmergency,
  transitionAdministrativeCampaign
} from "../src/services/adminCampaignLifecycle.js";
import {
  ensureAdministrativeCampaignPlacement
} from "../src/services/adminCampaignPlacements.js";
import {
  findEligibleAdministrativeCampaigns
} from "../src/services/adminCampaignEligibility.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;

test("administrative campaign core persists safely in an isolated MongoDB replica set", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90_000
}, async (t) => {
  await startReplica(t, executable);
  mongoose.set("autoIndex", false);

  await Promise.all([
    AdminCampaign.syncIndexes(),
    AdminCampaignRevision.syncIndexes(),
    AdminCampaignPlacement.syncIndexes(),
    AdminCampaignDeliveryState.syncIndexes(),
    AdminCampaignEvent.syncIndexes(),
    AdminCampaignExperiment.syncIndexes(),
    AdminCampaignExperimentRevision.syncIndexes(),
    AdminCampaignSequence.syncIndexes(),
    AdminCampaignSequenceRevision.syncIndexes(),
    AdminCampaignMedia.syncIndexes()
  ]);

  const actorId = new mongoose.Types.ObjectId();
  const now = new Date();
  const placement = await ensureAdministrativeCampaignPlacement({
    key: "home.hero",
    channel: "web",
    surface: "home",
    client: "web",
    layout: "hero",
    allowedTypes: ["banner"],
    maxPerPage: 1,
    popupPolicy: "blocked",
    priorityRule: "priority_then_created",
    enabled: true,
    version: 1
  });

  await assert.rejects(
    ensureAdministrativeCampaignPlacement({
      ...placement.toObject(),
      key: "home.hero",
      allowedTypes: ["banner", "banner"]
    }),
    /unique/
  );

  const campaign = await AdminCampaign.create({
    key: "campaign-core-test",
    name: "Campaign core test",
    type: "banner",
    priority: 250,
    startAt: new Date(now.getTime() - 60_000),
    endAt: new Date(now.getTime() + 10 * 60_000),
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId
  });

  const revisionInput = {
    content: { title: "Campaign title", description: "Safe description" },
    design: { theme: "adaptive", layout: "hero" },
    cta: { label: "Open", url: "/wallet", kind: "internal" },
    links: [],
    mediaIds: [],
    placements: [placement.key],
    targeting: { audience: "all", categoryIds: [], platforms: ["web"] },
    frequency: { mode: "always" },
    schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
  };

  const first = await createAdministrativeCampaignRevision({
    campaignId: campaign._id,
    actorId,
    changeSummary: "Initial revision",
    revision: revisionInput
  });
  assert.equal(first.version, 1);
  assert.equal(first.publishedAt, null);

  const second = await createAdministrativeCampaignRevision({
    campaignId: campaign._id,
    actorId,
    changeSummary: "Second revision",
    revision: {
      ...revisionInput,
      content: { title: "Second title" }
    }
  });
  assert.equal(second.version, 2);

  await updateAdministrativeCampaignDraftRevision({
    campaignId: campaign._id,
    revisionId: second._id,
    actorId,
    updates: { content: { title: "Updated draft" } }
  });
  const updatedSecond = await AdminCampaignRevision.findById(second._id).lean();
  assert.equal(updatedSecond.content.title, "Updated draft");

  const published = await publishAdministrativeCampaignRevision({
    campaignId: campaign._id,
    revisionId: first._id,
    actorId,
    now
  });
  assert.equal(published.campaign.status, "published");
  assert.equal(String(published.campaign.currentRevisionId), String(first._id));

  await assert.rejects(
    updateAdministrativeCampaignDraftRevision({
      campaignId: campaign._id,
      revisionId: first._id,
      actorId,
      updates: { content: { title: "Forbidden" } }
    }),
    /immutable/
  );
  const persistedFirst = await AdminCampaignRevision.findById(first._id).lean();
  assert.equal(persistedFirst.content.title, "Campaign title");

  const restored = await restoreAdministrativeCampaignRevision({
    campaignId: campaign._id,
    sourceRevisionId: first._id,
    actorId,
    changeSummary: "Restore initial content"
  });
  assert.equal(restored.version, 3);
  assert.equal(restored.content.title, "Campaign title");
  assert.equal(restored.publishedAt, null);

  const otherCampaign = await AdminCampaign.create({
    key: "campaign-core-other",
    name: "Other campaign",
    type: "banner",
    startAt: new Date(now.getTime() - 60_000),
    endAt: new Date(now.getTime() + 60_000),
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId
  });
  await assert.rejects(
    restoreAdministrativeCampaignRevision({
      campaignId: otherCampaign._id,
      sourceRevisionId: first._id,
      actorId
    }),
    /does not belong/
  );

  const eligible = await findEligibleAdministrativeCampaigns({
    placementKey: "home.hero",
    platform: "web",
    authenticated: false,
    now
  });
  assert.equal(eligible.campaigns.length, 1);
  assert.equal(String(eligible.campaigns[0].campaign._id), String(campaign._id));
  assert.equal(String(eligible.campaigns[0].revision._id), String(first._id));

  await transitionAdministrativeCampaign({
    campaignId: campaign._id,
    toStatus: "paused",
    actorId,
    now
  });
  assert.equal((await findEligibleAdministrativeCampaigns({
    placementKey: "home.hero",
    platform: "web",
    authenticated: false,
    now
  })).campaigns.length, 0);

  await stopAdministrativeCampaignEmergency({ campaignId: campaign._id, actorId });
  const emergencyCampaign = await AdminCampaign.findById(campaign._id).lean();
  assert.equal(emergencyCampaign.emergencyStopped, true);
  assert.equal(emergencyCampaign.status, "paused");

  await resumeAdministrativeCampaignAfterEmergency({ campaignId: campaign._id, actorId, now });
  const resumedCampaign = await AdminCampaign.findById(campaign._id).lean();
  assert.equal(resumedCampaign.emergencyStopped, false);
  assert.equal(resumedCampaign.status, "published");

  const concurrent = await Promise.all([
    createAdministrativeCampaignRevision({
      campaignId: campaign._id,
      actorId,
      revision: { ...revisionInput, content: { title: "Concurrent 1" } }
    }),
    createAdministrativeCampaignRevision({
      campaignId: campaign._id,
      actorId,
      revision: { ...revisionInput, content: { title: "Concurrent 2" } }
    }),
    createAdministrativeCampaignRevision({
      campaignId: campaign._id,
      actorId,
      revision: { ...revisionInput, content: { title: "Concurrent 3" } }
    })
  ]);
  assert.equal(new Set(concurrent.map(({ version }) => version)).size, 3);
  assert.equal(await AdminCampaignRevision.countDocuments({ campaignId: campaign._id }), 6);

  await AdminCampaign.collection.updateOne(
    { _id: campaign._id },
    { $set: { endAt: new Date(now.getTime() - 1_000) } }
  );
  assert.deepEqual(await expireAdministrativeCampaigns({ now, limit: 10 }), { expired: 1 });
  await transitionAdministrativeCampaign({
    campaignId: campaign._id,
    toStatus: "archived",
    actorId,
    now
  });
  const archived = await AdminCampaign.findById(campaign._id).lean();
  assert.equal(archived.status, "archived");

  const futureCampaign = await AdminCampaign.create({
    key: "campaign-core-scheduled",
    name: "Scheduled campaign",
    type: "banner",
    startAt: new Date(now.getTime() - 1_000),
    endAt: new Date(now.getTime() + 60_000),
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId
  });
  const scheduledRevision = await createAdministrativeCampaignRevision({
    campaignId: futureCampaign._id,
    actorId,
    revision: { ...revisionInput, placements: ["home.hero"] }
  });
  await publishAdministrativeCampaignRevision({
    campaignId: futureCampaign._id,
    revisionId: scheduledRevision._id,
    actorId,
    now: new Date(now.getTime() - 2_000)
  });
  assert.equal((await AdminCampaign.findById(futureCampaign._id).lean()).status, "scheduled");
  assert.deepEqual(await activateScheduledAdministrativeCampaigns({ now, limit: 10 }), { activated: 1 });

  await assert.rejects(
    AdminCampaign.create({
      key: "campaign-core-test",
      name: "Duplicate",
      type: "banner",
      startAt: now,
      endAt: new Date(now.getTime() + 60_000),
      timezone: "Asia/Aden",
      ownerId: actorId,
      createdBy: actorId,
      updatedBy: actorId
    }),
    /duplicate key/
  );

  const duplicateRevision = await AdminCampaignRevision.create({
    campaignId: campaign._id,
    version: 1,
    content: { title: "Duplicate" },
    placements: ["home.hero"],
    campaignType: "banner",
    createdBy: actorId
  }).catch((error) => error);
  assert.ok(duplicateRevision instanceof Error);

  const event = await AdminCampaignEvent.create({
    eventId: "event-core-test",
    campaignId: campaign._id,
    revisionId: first._id,
    placementKey: "home.hero",
    eventType: "impression",
    subjectHash: "a".repeat(64),
    platform: "web",
    occurredAt: now,
    dedupeKey: "event-core-test:impression"
  });
  await assert.rejects(
    AdminCampaignEvent.updateOne({ _id: event._id }, { $set: { appVersion: "1.0.0" } }),
    /immutable/
  );

  const state = await AdminCampaignDeliveryState.create({
    campaignId: campaign._id,
    revisionId: first._id,
    subjectType: "user",
    subjectKey: "b".repeat(64),
    lastShownAt: now,
    shownCount: 1,
    expiresAt: new Date(now.getTime() + 60_000)
  });
  assert.equal(state.shownCount, 1);

  const experiment = await AdminCampaignExperiment.create({
    campaignId: campaign._id,
    name: "Core experiment",
    createdBy: actorId,
    updatedBy: actorId
  });
  const experimentRevision = await AdminCampaignExperimentRevision.create({
    experimentId: experiment._id,
    campaignId: campaign._id,
    version: 1,
    variants: [
      { key: "a", label: "Variant A", revisionId: first._id, allocation: 50 },
      { key: "b", label: "Variant B", revisionId: second._id, allocation: 50 }
    ],
    primaryMetric: "unique_ctr",
    minimumUniqueViewers: 20,
    durationDays: 7,
    createdBy: actorId
  });
  assert.equal(experimentRevision.variants.length, 2);

  const sequence = await AdminCampaignSequence.create({
    key: "core-sequence",
    name: "Core sequence",
    createdBy: actorId,
    updatedBy: actorId
  });
  const sequenceRevision = await AdminCampaignSequenceRevision.create({
    sequenceId: sequence._id,
    version: 1,
    expiresAfterDays: 30,
    steps: [{
      key: "first",
      title: "First step",
      campaignId: campaign._id,
      campaignRevisionId: first._id,
      placementKey: placement.key
    }],
    createdBy: actorId
  });
  assert.equal(sequenceRevision.steps.length, 1);

  const media = await AdminCampaignMedia.create({
    storageKey: "campaign-media/core/image.webp",
    variants: { original: "campaign-media/core/image.webp" },
    mimeType: "image/webp",
    bytes: 1_024,
    width: 1200,
    height: 600,
    checksum: "c".repeat(64),
    name: "Core campaign image",
    ownerId: actorId
  });
  assert.equal(media.status, "draft");
});
