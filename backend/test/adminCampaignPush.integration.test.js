import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";
import { startReplica } from "../testSupport/studioReplica.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;
process.env.NODE_ENV = "test";
process.env.ADMIN_CAMPAIGN_PUSH_TRANSPORT = "mock";
process.env.JWT_ACCESS_SECRET = "cam-010-local-integration-access-secret";
process.env.JWT_REFRESH_SECRET = "cam-010-local-integration-refresh-secret";

test("CAM-010 push enforces consent, recovery, idempotency, cancellation and separate click metrics", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90_000
}, async (t) => {
  await startReplica(t, executable);
  mongoose.set("autoIndex", false);

  const [
    { default: User },
    { default: AdminCampaign },
    { default: AdminCampaignRevision },
    { default: AdminCampaignPlacement },
    { default: AdminCampaignPushJob },
    { default: AdminCampaignPushRecipient },
    { default: AdminCampaignPushFrequencyState },
    { default: AdminCampaignEvent },
    { default: AdminAuditLog },
    { default: adminPushRouter },
    { default: authRouter },
    { default: campaignRouter },
    { signAccessToken },
    { ensureAdministrativeCampaignPlacement },
    { createAdministrativeCampaignRevision, publishAdministrativeCampaignRevision },
    {
      cancelAdministrativeCampaignPushJob,
      createAdministrativeCampaignPushJob,
      recordAdministrativeCampaignPushClick,
      runAdministrativeCampaignPushWorkerOnce
    }
  ] = await Promise.all([
    import("../src/models/User.js"),
    import("../src/models/AdminCampaign.js"),
    import("../src/models/AdminCampaignRevision.js"),
    import("../src/models/AdminCampaignPlacement.js"),
    import("../src/models/AdminCampaignPushJob.js"),
    import("../src/models/AdminCampaignPushRecipient.js"),
    import("../src/models/AdminCampaignPushFrequencyState.js"),
    import("../src/models/AdminCampaignEvent.js"),
    import("../src/models/AdminAuditLog.js"),
    import("../src/routes/adminCampaignPush.js"),
    import("../src/routes/auth.js"),
    import("../src/routes/campaigns.js"),
    import("../src/config/jwt.js"),
    import("../src/services/adminCampaignPlacements.js"),
    import("../src/services/adminCampaignRevisions.js"),
    import("../src/services/adminCampaignPush.js")
  ]);

  await Promise.all([
    User.syncIndexes(),
    AdminCampaign.syncIndexes(),
    AdminCampaignRevision.syncIndexes(),
    AdminCampaignPlacement.syncIndexes(),
    AdminCampaignPushJob.syncIndexes(),
    AdminCampaignPushRecipient.syncIndexes(),
    AdminCampaignPushFrequencyState.syncIndexes(),
    AdminCampaignEvent.syncIndexes(),
    AdminAuditLog.syncIndexes()
  ]);

  const placement = await ensureAdministrativeCampaignPlacement({
    key: "push.web",
    channel: "web",
    surface: "push",
    client: "web",
    layout: "notice",
    allowedTypes: ["push"],
    maxPerPage: 1,
    popupPolicy: "blocked",
    enabled: true,
    version: 1
  });
  const suffix = `${process.pid}-${Date.now()}`;
  const admin = await User.create({
    name: `Push Admin ${suffix}`,
    email: `push-admin-${suffix}@local.test`,
    password: "local-test-password",
    role: "admin",
    pushSubscriptions: [{
      endpoint: "https://push.invalid/local-mock-admin",
      keys: { p256dh: "local-test-p256dh", auth: "local-test-auth" }
    }]
  });
  const noCampaignPermission = await User.create({
    name: `Push Read Denied ${suffix}`,
    email: `push-read-denied-${suffix}@local.test`,
    password: "local-test-password",
    role: "supervisor",
    permissions: []
  });
  const publisher = await User.create({
    name: `Push Publisher ${suffix}`,
    email: `push-publisher-${suffix}@local.test`,
    password: "local-test-password",
    role: "supervisor",
    permissions: ["campaigns_read", "campaigns_publish"]
  });
  const optedInUser = await User.create({
    name: `Push Recipient ${suffix}`,
    email: `push-recipient-${suffix}@local.test`,
    password: "local-test-password",
    role: "user",
    campaignPushConsent: { enabled: true, updatedAt: new Date() },
    pushSubscriptions: [{
      endpoint: "https://push.invalid/local-mock",
      keys: { p256dh: "local-test-p256dh", auth: "local-test-auth" }
    }]
  });
  const optedOutUser = await User.create({
    name: `Push Opt-out ${suffix}`,
    email: `push-optout-${suffix}@local.test`,
    password: "local-test-password",
    role: "user",
    pushSubscriptions: [{
      endpoint: "https://push.invalid/local-mock-optout",
      keys: { p256dh: "local-test-p256dh", auth: "local-test-auth" }
    }]
  });

  const app = express();
  app.use(express.json({ limit: "10kb" }));
  app.use("/api/admin/campaign-push", adminPushRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/campaigns", campaignRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const tokenFor = (user) => signAccessToken({ id: String(user._id), role: user.role });
  const request = async (path, { user, method = "GET", body } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${tokenFor(user)}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
  };

  assert.equal((await request("/api/admin/campaign-push/jobs")).status, 401);
  assert.equal((await request("/api/auth/campaign-push-consent")).status, 401);
  assert.equal((await request("/api/admin/campaign-push/jobs", { user: noCampaignPermission })).status, 403);
  assert.equal((await request("/api/admin/campaign-push/status", { user: publisher })).status, 200);
  const publicConfig = await request("/api/campaigns/config");
  assert.ok(publicConfig.data.supportedFeatures.includes("web_push"));
  assert.ok(publicConfig.data.serverRecordedEventTypes.includes("push_click"));
  assert.ok(publicConfig.data.supportedFeatures.includes("native_push"));
  assert.deepEqual((await request("/api/auth/campaign-push-consent", { user: optedOutUser })).data, {
    enabled: false,
    updatedAt: null
  });
  assert.equal((await request("/api/auth/campaign-push-consent", {
    user: optedOutUser,
    method: "PUT",
    body: { enabled: true }
  })).data.enabled, true);
  assert.equal((await request("/api/auth/campaign-push-consent", {
    user: optedOutUser,
    method: "PUT",
    body: { enabled: false }
  })).data.enabled, false);
  assert.equal((await User.findById(optedOutUser._id).select("pushSubscriptions").lean()).pushSubscriptions.length, 1);

  const now = new Date();
  const campaign = await AdminCampaign.create({
    key: `push-cam-${suffix}`,
    name: "Local push campaign",
    type: "push",
    startAt: new Date(now.getTime() - 60_000),
    endAt: new Date(now.getTime() + 30 * 60_000),
    timezone: "Asia/Aden",
    ownerId: admin._id,
    createdBy: admin._id,
    updatedBy: admin._id
  });
  const revision = await createAdministrativeCampaignRevision({
    campaignId: campaign._id,
    actorId: admin._id,
    changeSummary: "Local integration test",
    revision: {
      content: { title: "اختبار إشعار", description: "محتوى محلي" },
      design: { theme: "adaptive", layout: "notice" },
      cta: { label: "فتح سوقك", url: "/account", kind: "internal" },
      links: [],
      mediaIds: [],
      placements: [placement.key],
      targeting: { audience: "all", categoryIds: [], platforms: ["web"], rules: null },
      frequency: { mode: "once", maxCount: 1 },
      schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
    }
  });
  const { campaign: publishedCampaign, revision: publishedRevision } = await publishAdministrativeCampaignRevision({
    campaignId: campaign._id,
    revisionId: revision._id,
    actorId: admin._id,
    now
  });
  assert.equal(publishedCampaign.status, "published");

  await AdminCampaignPlacement.updateOne(
    { _id: placement._id },
    { $set: { allowedTypes: ["banner"] } }
  );
  await assert.rejects(
    createAdministrativeCampaignPushJob({
      campaignId: campaign._id,
      revisionId: publishedRevision._id,
      actorId: admin._id,
      scheduledAt: new Date(now.getTime() + 1_000),
      idempotencyKey: `push-invalid-placement-${suffix}`,
      now
    }),
    /Only the current published push campaign revision can be sent/
  );
  await AdminCampaignPlacement.updateOne(
    { _id: placement._id },
    { $set: { allowedTypes: ["push"] } }
  );

  const idempotencyKey = `push-test-${suffix}`;
  const scheduledAt = new Date(now.getTime() + 1_000);
  const firstJob = await createAdministrativeCampaignPushJob({
    campaignId: campaign._id,
    revisionId: publishedRevision._id,
    actorId: admin._id,
    scheduledAt,
    idempotencyKey,
    now
  });
  const duplicateJob = await createAdministrativeCampaignPushJob({
    campaignId: campaign._id,
    revisionId: publishedRevision._id,
    actorId: admin._id,
    scheduledAt,
    idempotencyKey,
    now
  });
  assert.equal(String(duplicateJob._id), String(firstJob._id));
  const apiScheduled = await request("/api/admin/campaign-push/jobs", {
    user: publisher,
    method: "POST",
    body: {
      campaignId: String(campaign._id),
      revisionId: String(publishedRevision._id),
      scheduledAt: new Date(now.getTime() + 120_000).toISOString(),
      idempotencyKey: `push-api-${suffix}`
    }
  });
  assert.equal(apiScheduled.status, 201);
  await cancelAdministrativeCampaignPushJob(apiScheduled.data.id, publisher._id, now);
  const apiTestSend = await request("/api/admin/campaign-push/test", {
    user: admin,
    method: "POST",
    body: { campaignId: String(campaign._id), revisionId: String(publishedRevision._id) }
  });
  assert.equal(apiTestSend.status, 200);
  assert.deepEqual(apiTestSend.data, {
    status: "provider_accepted",
    provider: "local-mock",
    campaignId: String(campaign._id)
  });

  await runAdministrativeCampaignPushWorkerOnce(new Date(scheduledAt.getTime() + 1));
  await runAdministrativeCampaignPushWorkerOnce(new Date(scheduledAt.getTime() + 2));
  const completedJob = await AdminCampaignPushJob.findById(firstJob._id).lean();
  assert.equal(completedJob.status, "completed");
  assert.equal(completedJob.eligibleCount, 1);
  assert.equal(completedJob.acceptedCount, 1);
  assert.equal(await AdminCampaignPushRecipient.countDocuments({ jobId: firstJob._id, userId: optedInUser._id, status: "accepted" }), 1);
  assert.equal(await AdminCampaignPushRecipient.countDocuments({ jobId: firstJob._id, userId: optedOutUser._id }), 0);
  assert.equal(await AdminCampaignEvent.countDocuments({ campaignId: campaign._id, eventType: "impression" }), 0);
  assert.equal(await AdminCampaignPushFrequencyState.countDocuments({ campaignId: campaign._id, acceptedCount: 1 }), 1);

  const repeatedJob = await createAdministrativeCampaignPushJob({
    campaignId: campaign._id,
    revisionId: publishedRevision._id,
    actorId: admin._id,
    scheduledAt: new Date(now.getTime() + 2_000),
    idempotencyKey: `push-frequency-${suffix}`,
    now
  });
  await runAdministrativeCampaignPushWorkerOnce(new Date(now.getTime() + 3_000));
  await runAdministrativeCampaignPushWorkerOnce(new Date(now.getTime() + 4_000));
  const frequencyLimitedJob = await AdminCampaignPushJob.findById(repeatedJob._id).lean();
  assert.equal(frequencyLimitedJob.status, "completed");
  assert.equal(frequencyLimitedJob.acceptedCount, 0);
  assert.equal(frequencyLimitedJob.skippedCount, 1);

  const staleJob = await createAdministrativeCampaignPushJob({
    campaignId: campaign._id,
    revisionId: publishedRevision._id,
    actorId: admin._id,
    scheduledAt: new Date(now.getTime() + 5_000),
    idempotencyKey: `push-recovery-${suffix}`,
    now
  });
  const staleFrequencyKey = "a".repeat(64);
  await Promise.all([
    AdminCampaignPushJob.updateOne(
      { _id: staleJob._id },
      {
        $set: {
          status: "processing",
          leaseOwner: "expired-local-worker",
          leaseExpiresAt: new Date(now.getTime() - 1),
          enumerationComplete: true
        }
      }
    ),
    AdminCampaignPushFrequencyState.create({
      key: staleFrequencyKey,
      campaignId: campaign._id,
      subjectKey: "b".repeat(64),
      mode: "once",
      periodKey: "recovery",
      pendingCount: 1,
      cleanupAt: new Date(now.getTime() + 90 * 24 * 60 * 60_000)
    }),
    AdminCampaignPushRecipient.create({
      jobId: staleJob._id,
      userId: optedInUser._id,
      status: "processing",
      attemptCount: 1,
      frequencyKey: staleFrequencyKey,
      leaseExpiresAt: new Date(now.getTime() - 1),
      cleanupAt: new Date(now.getTime() + 90 * 24 * 60 * 60_000)
    })
  ]);
  await runAdministrativeCampaignPushWorkerOnce(new Date(now.getTime() + 6_000));
  const recoveredJob = await AdminCampaignPushJob.findById(staleJob._id).lean();
  const recoveredRecipient = await AdminCampaignPushRecipient.findOne({ jobId: staleJob._id }).lean();
  const recoveredFrequency = await AdminCampaignPushFrequencyState.findOne({ key: staleFrequencyKey }).lean();
  assert.equal(recoveredJob.status, "completed");
  assert.equal(recoveredJob.unknownCount, 1);
  assert.equal(recoveredRecipient.status, "unknown");
  assert.equal(recoveredFrequency.pendingCount, 0);
  assert.equal(recoveredFrequency.unknownCount, 1);

  const clickResult = await recordAdministrativeCampaignPushClick({
    jobId: firstJob._id,
    userId: optedInUser._id,
    now: new Date(scheduledAt.getTime() + 3)
  });
  assert.equal(clickResult.recorded, true);
  assert.equal(await AdminCampaignEvent.countDocuments({ campaignId: campaign._id, eventType: "push_click" }), 1);
  assert.equal(await recordAdministrativeCampaignPushClick({
    jobId: firstJob._id,
    userId: optedInUser._id,
    now: new Date(scheduledAt.getTime() + 4)
  }).then(({ recorded }) => recorded), false);

  const apiClick = await request("/api/campaigns/push-click", {
    user: optedInUser,
    method: "POST",
    body: { jobId: String(firstJob._id) }
  });
  assert.equal(apiClick.status, 200);

  const cancellableJob = await createAdministrativeCampaignPushJob({
    campaignId: campaign._id,
    revisionId: publishedRevision._id,
    actorId: admin._id,
    scheduledAt: new Date(scheduledAt.getTime() + 60_000),
    idempotencyKey: `push-cancel-${suffix}`,
    now
  });
  const cancelled = await cancelAdministrativeCampaignPushJob(cancellableJob._id, admin._id, now);
  assert.equal(cancelled.status, "cancelled");
  assert.equal((await AdminCampaignPushJob.findById(cancellableJob._id).lean()).status, "cancelled");

  const { createAuthSession } = await import("../src/services/authSessions.js");
  const { default: NativePushDevice } = await import("../src/models/NativePushDevice.js");
  await User.updateOne({ _id: optedInUser._id }, { $set: { nativeCampaignPushConsent: true } });
  const { session: nativeSession, accessToken: nativeAccess } = await createAuthSession({
    user: optedInUser, context: { appType: "native", storeProfileId: null }
  });
  const { default: nativeAuthRouter } = await import("../src/routes/nativeAuth.js");
  app.use("/api/auth/native", nativeAuthRouter);
  const nativeRequest = async (path, body) => {
    const response = await fetch(`${origin}/api/auth/native/push/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Connection: "close", Authorization: `Bearer ${nativeAccess}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
  };
  assert.equal((await nativeRequest("config")).data.campaignConsent, true);
  assert.equal((await nativeRequest("campaign-consent", { enabled: false })).status, 200);
  assert.equal((await nativeRequest("config")).data.campaignConsent, false);
  await User.updateOne({ _id: optedInUser._id }, { $set: { nativeCampaignPushConsent: true } });
  await NativePushDevice.create({
    userId: optedInUser._id, sessionId: nativeSession.sessionId,
    token: "ExpoPushToken[isolated_native_campaign_123]", platform: "android", appVersion: "2.1.0",
    expiresAt: new Date(now.getTime() + 3600_000)
  });
  const nativeCampaign = await AdminCampaign.create({
    key: `native-push-${suffix}`, name: "Native Push fixture", type: "push",
    startAt: new Date(now.getTime() - 60_000), endAt: new Date(now.getTime() + 30 * 60_000),
    timezone: "Asia/Aden", ownerId: admin._id, createdBy: admin._id, updatedBy: admin._id
  });
  await ensureAdministrativeCampaignPlacement({
    key: "push.native", channel: "native", surface: "push", client: "native",
    layout: "notice", allowedTypes: ["push"], maxPerPage: 1, popupPolicy: "blocked", enabled: true, version: 1
  });
  const nativeRevision = await createAdministrativeCampaignRevision({
    campaignId: nativeCampaign._id, actorId: admin._id, changeSummary: "Native placement fixture",
    revision: {
      content: { title: "اختبار Native", description: "إشعار اصطناعي" },
      design: { theme: "adaptive", layout: "notice" }, cta: { label: "فتح", url: "/account", kind: "internal" },
      links: [], mediaIds: [], placements: ["push.native"],
      targeting: { audience: "all", categoryIds: [], platforms: ["native"],
        rules: { version: 1, kind: "group", operator: "and", conditions: [
          { kind: "condition", field: "platform", operator: "eq", value: "android" },
          { kind: "condition", field: "appVersion", operator: "gte", value: "2.0.0" },
        ] } },
      frequency: { mode: "once", maxCount: 1 }, schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
    }
  });
  await publishAdministrativeCampaignRevision({ campaignId: nativeCampaign._id, revisionId: nativeRevision._id, actorId: admin._id, now });
  const nativeScheduledAt = new Date(Date.now() + 45_000);
  const nativeInput = {
    campaignId: String(nativeCampaign._id), revisionId: String(nativeRevision._id),
    scheduledAt: nativeScheduledAt.toISOString(), idempotencyKey: `push-native-${suffix}`
  };
  const scheduledNative = await request("/api/admin/campaign-push/jobs", { user: publisher, method: "POST", body: nativeInput });
  assert.equal(scheduledNative.status, 201, JSON.stringify(scheduledNative.data));
  const duplicateNative = await request("/api/admin/campaign-push/jobs", { user: publisher, method: "POST", body: nativeInput });
  assert.equal(duplicateNative.data.id, scheduledNative.data.id);
  assert.equal(await runAdministrativeCampaignPushWorkerOnce(new Date(nativeScheduledAt.getTime() - 1)), false);
  await runAdministrativeCampaignPushWorkerOnce(nativeScheduledAt);
  const competingWorker = await import("../src/services/adminCampaignPush.js?isolated-native-worker");
  await Promise.all([
    runAdministrativeCampaignPushWorkerOnce(new Date(nativeScheduledAt.getTime() + 1)),
    competingWorker.runAdministrativeCampaignPushWorkerOnce(new Date(nativeScheduledAt.getTime() + 1))
  ]);
  const nativeJob = await AdminCampaignPushJob.findById(scheduledNative.data.id).lean();
  assert.equal(nativeJob.placementKey, "push.native");
  assert.equal(nativeJob.acceptedCount, 1);
  assert.equal(await AdminCampaignPushRecipient.countDocuments({ jobId: nativeJob._id, status: "accepted" }), 1);
  assert.equal((await recordAdministrativeCampaignPushClick({ jobId: nativeJob._id, userId: optedInUser._id })).recorded, false);
  assert.equal((await nativeRequest("campaign-click", { jobId: String(nativeJob._id) })).data.recorded, true);
  assert.equal((await nativeRequest("campaign-click", { jobId: String(nativeJob._id) })).data.recorded, false);

  const revokedConsentAt = new Date(nativeScheduledAt.getTime() + 10_000);
  const consentJob = await createAdministrativeCampaignPushJob({
    ...nativeInput, actorId: admin._id, scheduledAt: revokedConsentAt, idempotencyKey: `native-opt-out-${suffix}`, now
  });
  await runAdministrativeCampaignPushWorkerOnce(revokedConsentAt);
  await User.updateOne({ _id: optedInUser._id }, { $set: { nativeCampaignPushConsent: false } });
  await runAdministrativeCampaignPushWorkerOnce(new Date(revokedConsentAt.getTime() + 1));
  const optedOutRecipient = await AdminCampaignPushRecipient.findOne({ jobId: consentJob._id }).lean();
  assert.equal(optedOutRecipient.resultCode, "consent_or_subscription_missing");
  assert.equal((await AdminCampaignPushJob.findById(consentJob._id).lean()).acceptedCount, 0);

  const nativeCancelledAt = new Date(nativeScheduledAt.getTime() + 20_000);
  const nativeCancelled = await createAdministrativeCampaignPushJob({
    ...nativeInput, actorId: admin._id, scheduledAt: nativeCancelledAt, idempotencyKey: `native-cancel-${suffix}`, now
  });
  await cancelAdministrativeCampaignPushJob(nativeCancelled._id, admin._id, now);
  assert.equal(await runAdministrativeCampaignPushWorkerOnce(nativeCancelledAt), false);
  assert.equal(await AdminCampaignPushRecipient.countDocuments({ jobId: nativeCancelled._id }), 0);
});
