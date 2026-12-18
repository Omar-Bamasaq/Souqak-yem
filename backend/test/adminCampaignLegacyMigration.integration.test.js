import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import mongoose from "mongoose";
import AdminCampaign from "../src/models/AdminCampaign.js";
import AdminCampaignMedia from "../src/models/AdminCampaignMedia.js";
import AdminCampaignMigrationLedger from "../src/models/AdminCampaignMigrationLedger.js";
import AdminCampaignPlacement from "../src/models/AdminCampaignPlacement.js";
import AdminCampaignRevision from "../src/models/AdminCampaignRevision.js";
import User from "../src/models/User.js";
import {
  LEGACY_CAMPAIGN_CATALOG,
  LEGACY_CAMPAIGN_MIGRATION_VERSION
} from "../src/config/adminCampaignLegacyCatalog.js";
import { createAdministrativeCampaignRevision, publishAdministrativeCampaignRevision } from "../src/services/adminCampaignRevisions.js";
import { runLegacyCampaignMigration, validateLocalCampaignMigrationUri } from "../src/services/adminCampaignLegacyMigration.js";
import { findEligibleAdministrativeCampaigns } from "../src/services/adminCampaignEligibility.js";

function createTestTarget(environment) {
  if (environment.RUN_CAMPAIGN_MIGRATION_INTEGRATION !== "YES"
    || environment.CAMPAIGN_MIGRATION_TEST_ISOLATED_ENV !== "YES"
    || !environment.CAMPAIGN_MIGRATION_TEST_MONGO_URI) return null;

  const parsed = new URL(environment.CAMPAIGN_MIGRATION_TEST_MONGO_URI);
  if (parsed.pathname !== "/souqak_cam006_test") {
    throw new Error("Campaign migration integration must use the exact souqak_cam006_test URI template");
  }
  const runId = crypto.randomUUID().replace(/-/g, "");
  const database = `souqak_cam006_${process.pid}_${runId}_test`;
  parsed.pathname = `/${database}`;
  const target = { database, uri: parsed.toString(), runId };
  validateLocalCampaignMigrationUri(target.uri);
  return target;
}

const target = createTestTarget(process.env);
const PARTIAL_FAILURE_CAMPAIGN = {
  migrationKey: "cam006-test-partial-failure",
  key: "cam006-test-partial-failure",
  name: "اختبار الفشل الجزئي",
  sourcePaths: ["test/fixture"],
  placements: ["home.services"],
  content: { title: "<unsafe>", description: "" },
  cta: { label: "فتح", url: "/wallet" },
  type: "service_card"
};
const CONFLICT_CAMPAIGN = {
  migrationKey: "cam006-test-owned-key-conflict",
  key: "cam006-test-owned-key-conflict",
  name: "اختبار تعارض المفتاح",
  sourcePaths: ["test/fixture"],
  placements: ["home.services"],
  content: { title: "حملة اختبار", description: "" },
  cta: { label: "فتح", url: "/wallet" },
  type: "service_card"
};

test("CAM-006 migration is idempotent and preserves administrative edits on isolated local MongoDB", {
  skip: target ? false : "Opt in with a dedicated local MongoDB test URI and explicit isolated-test flags.",
  timeout: 120_000
}, async () => {
  let owned = false;
  let mediaDirectory;
  try {
    await mongoose.connect(target.uri, { serverSelectionTimeoutMS: 5_000 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const hosts = hello.hosts || [hello.me].filter(Boolean);
    if (!hello.setName || !hello.isWritablePrimary || !hosts.length
      || hosts.some((host) => !/^(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host))) {
      throw new Error("Campaign migration integration requires a writable loopback-only Mongo replica set");
    }
    await mongoose.connection.db.collection("cam006_test_ownership").insertOne({
      _id: target.runId,
      database: target.database,
      createdAt: new Date()
    });
    owned = true;
    mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "cam006-media-"));
    const actor = await User.create({
      name: "CAM006 integration admin",
      email: `${target.runId}@cam006.test`,
      password: "test-only-hash",
      role: "admin"
    });

    const plan = await runLegacyCampaignMigration({
      dryRun: true,
      catalog: LEGACY_CAMPAIGN_CATALOG,
      mediaDirectory
    });
    assert.equal(plan.summary.planned, 13);
    assert.equal(await AdminCampaign.countDocuments(), 0);
    assert.equal(await AdminCampaignMigrationLedger.countDocuments(), 0);
    assert.equal(await AdminCampaignPlacement.countDocuments(), 0);

    const applied = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      catalog: LEGACY_CAMPAIGN_CATALOG,
      mediaDirectory
    });
    assert.equal(applied.summary.created, 13);
    assert.equal(await AdminCampaign.countDocuments(), 13);
    assert.equal(await AdminCampaignMigrationLedger.countDocuments({ status: "completed" }), 13);
    assert.equal(await AdminCampaignRevision.countDocuments(), 13);
    assert.equal(await AdminCampaignMedia.countDocuments({ status: "ready" }), 1);

    const partner = await AdminCampaign.findOne({ key: "legacy-home-partners" }).lean();
    const partnerRevision = await AdminCampaignRevision.findOne({ campaignId: partner._id }).lean();
    const partnerMedia = await AdminCampaignMedia.findById(partnerRevision.content.imageMediaId).lean();
    assert.ok(partnerMedia);
    assert.equal(partnerMedia.mimeType, "image/webp");
    assert.ok(partnerMedia.variants.small && partnerMedia.variants.medium && partnerMedia.variants.large);
    for (const filename of Object.values(partnerMedia.variants)) {
      assert.ok((await fs.stat(path.join(mediaDirectory, filename))).size > 0);
    }

    const editedRevision = await AdminCampaignRevision.findOneAndUpdate(
      { campaignId: partner._id, publishedAt: null },
      { $set: { "content.description": "تعديل إداري محفوظ" } },
      { new: true }
    );
    const repeated = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      catalog: LEGACY_CAMPAIGN_CATALOG,
      mediaDirectory
    });
    assert.equal(repeated.summary.skipped, 13);
    assert.equal(await AdminCampaign.countDocuments(), 13);
    assert.equal((await AdminCampaignRevision.findById(editedRevision._id)).content.description, "تعديل إداري محفوظ");
    assert.equal(await AdminCampaignMedia.countDocuments({ status: "ready" }), 1);

    await AdminCampaign.create({
      key: CONFLICT_CAMPAIGN.key,
      name: CONFLICT_CAMPAIGN.name,
      type: "service_card",
      startAt: new Date(),
      endAt: new Date(Date.now() + 60_000),
      timezone: "Asia/Aden",
      ownerId: actor._id,
      createdBy: actor._id,
      updatedBy: actor._id
    });
    const conflictAfterOwnership = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      catalog: [CONFLICT_CAMPAIGN],
      mediaDirectory
    });
    assert.equal(conflictAfterOwnership.summary.conflicts, 1);

    const firstPartial = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      catalog: [PARTIAL_FAILURE_CAMPAIGN],
      mediaDirectory
    });
    assert.equal(firstPartial.summary.failed, 1);
    assert.equal(await AdminCampaign.countDocuments({ key: PARTIAL_FAILURE_CAMPAIGN.key }), 1);
    const secondPartial = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      catalog: [PARTIAL_FAILURE_CAMPAIGN],
      mediaDirectory
    });
    assert.equal(secondPartial.summary.failed, 1);
    assert.equal(await AdminCampaign.countDocuments({ key: PARTIAL_FAILURE_CAMPAIGN.key }), 1);

    const publishResult = await publishAdministrativeCampaignRevision({
      campaignId: partner._id,
      revisionId: partnerRevision._id,
      actorId: actor._id
    });
    assert.equal(publishResult.campaign.status, "published");
    const administrativeDraft = await createAdministrativeCampaignRevision({
      campaignId: partner._id,
      actorId: actor._id,
      changeSummary: "مسودة إدارية مستقلة",
      revision: {
        content: { ...partnerRevision.content, title: "عنوان إداري جديد" },
        design: partnerRevision.design,
        cta: partnerRevision.cta,
        links: partnerRevision.links,
        mediaIds: partnerRevision.mediaIds,
        placements: partnerRevision.placements,
        targeting: partnerRevision.targeting,
        frequency: partnerRevision.frequency,
        schedule: partnerRevision.schedule
      }
    });
    const storeCampaign = await AdminCampaign.findOne({ key: "legacy-service-store" }).lean();
    const storeDefinition = LEGACY_CAMPAIGN_CATALOG.find(({ key }) => key === storeCampaign.key);
    const publishedDraft = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      publish: true,
      catalog: [storeDefinition],
      mediaDirectory
    });
    assert.equal(publishedDraft.summary.skipped, 1);
    assert.equal(publishedDraft.items[0].campaignStatus, "published");

    await AdminCampaign.collection.updateOne(
      { _id: storeCampaign._id, status: "published" },
      { $set: { status: "scheduled", startAt: new Date(Date.now() - 1_000) } }
    );
    const resumedScheduled = await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      publish: true,
      catalog: [storeDefinition],
      mediaDirectory
    });
    assert.equal(resumedScheduled.items[0].campaignStatus, "published");

    await runLegacyCampaignMigration({
      actorId: actor._id,
      dryRun: false,
      publish: true,
      catalog: LEGACY_CAMPAIGN_CATALOG,
      mediaDirectory
    });
    const eligibilityNow = new Date();
    assert.equal((await findEligibleAdministrativeCampaigns({
      placementKey: "home.services",
      platform: "web",
      authenticated: true,
      userId: actor._id,
      now: eligibilityNow
    })).campaigns.length, 10);
    assert.equal((await findEligibleAdministrativeCampaigns({
      placementKey: "home.partner",
      platform: "web",
      authenticated: true,
      userId: actor._id,
      now: eligibilityNow
    })).campaigns.length, 1);
    assert.equal((await findEligibleAdministrativeCampaigns({
      placementKey: "home.feed",
      platform: "web",
      authenticated: true,
      userId: actor._id,
      now: eligibilityNow
    })).campaigns.length, 2);

    const rollbackPlan = await runLegacyCampaignMigration({
      actorId: actor._id,
      rollback: true,
      dryRun: true,
      mediaDirectory
    });
    assert.equal(rollbackPlan.summary.planned, 12);
    assert.equal(rollbackPlan.summary.skipped, 1);
    const rollback = await runLegacyCampaignMigration({
      actorId: actor._id,
      rollback: true,
      dryRun: false,
      mediaDirectory
    });
    assert.equal(rollback.summary.rolledBack, 12);
    assert.equal((await AdminCampaign.findById(partner._id)).status, "published");
    assert.equal((await AdminCampaign.findById(storeCampaign._id)).status, "paused");
    assert.ok(await AdminCampaignRevision.findById(administrativeDraft._id));
    assert.equal(await AdminCampaign.countDocuments(), 15);
    assert.equal(LEGACY_CAMPAIGN_MIGRATION_VERSION, 1);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.disconnect();
      } else {
      const owner = await mongoose.connection.db.collection("cam006_test_ownership")
        .findOne({ _id: target.runId, database: target.database }).catch(() => null);
      if (owned && owner && mongoose.connection.name === target.database) {
        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        const hosts = hello.hosts || [hello.me].filter(Boolean);
        if (hosts.length && hosts.every((host) => /^(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host))) {
          await mongoose.connection.dropDatabase();
        }
      }
      await mongoose.disconnect();
      }
    }
    if (mediaDirectory) await fs.rm(mediaDirectory, { recursive: true, force: true });
  }
});
