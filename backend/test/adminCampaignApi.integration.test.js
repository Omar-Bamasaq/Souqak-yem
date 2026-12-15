import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";
import { startReplica } from "../testSupport/studioReplica.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;

test("CAM-002 administrative and public campaign APIs enforce security and lifecycle", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90_000
}, async (t) => {
  process.env.JWT_ACCESS_SECRET = "cam-002-integration-access-secret";
  process.env.JWT_REFRESH_SECRET = "cam-002-integration-refresh-secret";
  process.env.ADMIN_CAMPAIGN_ELIGIBILITY_SECRET = "cam-002-integration-eligibility-secret";
  process.env.NODE_ENV = "test";

  await startReplica(t, executable);
  mongoose.set("autoIndex", false);

  const [
    { default: User },
    { default: AdminAuditLog },
    { default: AdminCampaign },
    { default: AdminCampaignRevision },
    { default: AdminCampaignPlacement },
    { default: AdminCampaignDeliveryState },
    { default: AdminCampaignEvent },
    { default: AdminCampaignExperiment },
    { default: AdminCampaignSequence },
    { default: AdminCampaignMedia },
    { default: AdminCampaignEmergencyState },
    { default: adminCampaignRouter },
    { default: campaignRouter },
    { signAccessToken },
    {
      createAdministrativeCampaignEligibilityToken,
      verifyAdministrativeCampaignEligibilityToken
    }
  ] = await Promise.all([
    import("../src/models/User.js"),
    import("../src/models/AdminAuditLog.js"),
    import("../src/models/AdminCampaign.js"),
    import("../src/models/AdminCampaignRevision.js"),
    import("../src/models/AdminCampaignPlacement.js"),
    import("../src/models/AdminCampaignDeliveryState.js"),
    import("../src/models/AdminCampaignEvent.js"),
    import("../src/models/AdminCampaignExperiment.js"),
    import("../src/models/AdminCampaignSequence.js"),
    import("../src/models/AdminCampaignMedia.js"),
    import("../src/models/AdminCampaignEmergencyState.js"),
    import("../src/routes/adminCampaigns.js"),
    import("../src/routes/campaigns.js"),
    import("../src/config/jwt.js"),
    import("../src/services/adminCampaignTokens.js")
  ]);

  await Promise.all([
    User.syncIndexes(),
    AdminAuditLog.syncIndexes(),
    AdminCampaign.syncIndexes(),
    AdminCampaignRevision.syncIndexes(),
    AdminCampaignPlacement.syncIndexes(),
    AdminCampaignDeliveryState.syncIndexes(),
    AdminCampaignEvent.syncIndexes(),
    AdminCampaignExperiment.syncIndexes(),
    AdminCampaignSequence.syncIndexes(),
    AdminCampaignMedia.syncIndexes(),
    AdminCampaignEmergencyState.syncIndexes()
  ]);

  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "10kb" }));
  app.use("/api/admin/campaigns", adminCampaignRouter);
  app.use("/api/campaigns", campaignRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const suffix = `${process.pid}-${Date.now()}`;

  const users = await Promise.all([
    User.create({ name: `Campaign Admin ${suffix}`, email: `campaign-admin-${suffix}@local.test`, password: "test-password", role: "admin" }),
    User.create({ name: `Campaign User ${suffix}`, email: `campaign-user-${suffix}@local.test`, password: "test-password", role: "user" }),
    User.create({ name: `Campaign Empty Supervisor ${suffix}`, email: `campaign-empty-${suffix}@local.test`, password: "test-password", role: "supervisor", permissions: [] }),
    User.create({ name: `Campaign Reader ${suffix}`, email: `campaign-reader-${suffix}@local.test`, password: "test-password", role: "supervisor", permissions: ["campaigns_read"] }),
    User.create({ name: `Campaign Writer ${suffix}`, email: `campaign-writer-${suffix}@local.test`, password: "test-password", role: "supervisor", permissions: ["campaigns_write"] }),
    User.create({ name: `Campaign Publisher ${suffix}`, email: `campaign-publisher-${suffix}@local.test`, password: "test-password", role: "supervisor", permissions: ["campaigns_read", "campaigns_publish"] }),
    User.create({ name: `Campaign Placements ${suffix}`, email: `campaign-placement-${suffix}@local.test`, password: "test-password", role: "supervisor", permissions: ["campaigns_read", "campaigns_placements"] })
  ]);
  const [administrator, ordinary, emptySupervisor, reader, writer, publisher, placementsAdmin] = users;
  const tokenFor = (user) => signAccessToken({ id: String(user._id), role: user.role });
  const request = async (path, { token, method = "GET", body, headers = {} } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8_000)
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };

  assert.equal((await request("/api/admin/campaigns")).status, 401);
  assert.equal((await request("/api/admin/campaigns", { token: tokenFor(ordinary) })).status, 403);
  assert.equal((await request("/api/admin/campaigns", { token: tokenFor(emptySupervisor) })).status, 403);
  assert.equal((await request("/api/admin/campaigns", { token: tokenFor(reader) })).status, 200);

  const startAt = new Date(Date.now() - 60_000);
  const endAt = new Date(Date.now() + 30 * 60_000);
  const create = await request("/api/admin/campaigns", {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      key: `api-campaign-${suffix}`,
      name: "API campaign",
      type: "banner",
      priority: 200,
      startAt,
      endAt,
      timezone: "Asia/Aden"
    }
  });
  assert.equal(create.status, 201);
  const campaignId = create.body._id;
  assert.equal(create.body.status, "draft");

  const injectionCreate = await request("/api/admin/campaigns", {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      key: { $ne: null },
      name: "Injected",
      type: "banner",
      startAt,
      endAt,
      timezone: "Asia/Aden"
    }
  });
  assert.equal(injectionCreate.status, 400);

  const massAssignment = await request(`/api/admin/campaigns/${campaignId}`, {
    token: tokenFor(administrator),
    method: "PATCH",
    body: { status: "published", currentRevisionId: "000000000000000000000000" }
  });
  assert.equal(massAssignment.status, 400);

  const forbiddenPatch = await request(`/api/admin/campaigns/${campaignId}`, {
    token: tokenFor(reader),
    method: "PATCH",
    body: { name: "Forbidden" }
  });
  assert.equal(forbiddenPatch.status, 403);

  const patch = await request(`/api/admin/campaigns/${campaignId}`, {
    token: tokenFor(writer),
    method: "PATCH",
    body: { name: "Updated API campaign", priority: 250 }
  });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.name, "Updated API campaign");

  const unsafeRevision = await request(`/api/admin/campaigns/${campaignId}/revisions`, {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      content: { title: "Unsafe" },
      placements: ["home.hero"],
      cta: { label: "Run", url: "javascript:alert(1)", kind: "external" }
    }
  });
  assert.equal(unsafeRevision.status, 400);

  const revisionCreate = await request(`/api/admin/campaigns/${campaignId}/revisions`, {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      content: { title: "Safe API campaign", description: "A safe description" },
      design: { theme: "adaptive", layout: "hero" },
      cta: { label: "Open", url: "/wallet", kind: "internal" },
      links: [],
      mediaIds: [],
      placements: ["home.hero"],
      targeting: { audience: "all", categoryIds: [], platforms: ["web"] },
      frequency: { mode: "always" },
      schedule: { mode: "campaign_window", timezone: "Asia/Aden" },
      changeSummary: "Initial API revision"
    }
  });
  assert.equal(revisionCreate.status, 201, JSON.stringify(revisionCreate.body));
  const revisionId = revisionCreate.body._id;

  const crossCampaignPatch = await request(`/api/admin/campaigns/${new mongoose.Types.ObjectId()}/revisions/${revisionId}`, {
    token: tokenFor(administrator),
    method: "PATCH",
    body: { changeSummary: "Cross-campaign mutation" }
  });
  assert.equal(crossCampaignPatch.status, 404);

  const draftPublic = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0" }
  });
  assert.equal(draftPublic.status, 200);
  assert.deepEqual(draftPublic.body.campaigns, []);

  const config = await request("/api/campaigns/config");
  assert.equal(config.status, 200);
  assert.equal(config.body.apiVersion, 1);
  assert.equal(config.body.emergencyStopped, false);

  const invalidVersion = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "javascript:alert(1)" }
  });
  assert.equal(invalidVersion.status, 400);

  const publish = await request(`/api/admin/campaigns/${campaignId}/publish`, {
    token: tokenFor(publisher),
    method: "POST",
    body: { revisionId }
  });
  assert.equal(publish.status, 200);

  const eligible = await request("/api/campaigns/eligible", {
    method: "POST",
    body: {
      placementKey: "home.hero",
      platform: "web",
      appVersion: "0.1.0",
      role: "admin",
      verificationStatus: "verified"
    }
  });
  assert.equal(eligible.status, 200);
  assert.equal(eligible.body.campaigns.length, 1);
  assert.equal(eligible.body.campaigns[0].id, campaignId);
  assert.equal(eligible.body.campaigns[0].revisionId, revisionId);
  assert.equal("currentRevisionId" in eligible.body.campaigns[0], false);
  assert.equal("imageMediaId" in eligible.body.campaigns[0].content, false);
  const eligibilityToken = eligible.body.campaigns[0].eligibilityToken;

  const forgedEvent = await request(`/api/campaigns/${campaignId}/events`, {
    method: "POST",
    body: {
      eligibilityToken: `${eligibilityToken.slice(0, -1)}x`,
      eventId: "forged-event",
      eventType: "impression"
    }
  });
  assert.equal(forgedEvent.status, 403);

  const wrongAuthentication = await request(`/api/campaigns/${campaignId}/events`, {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      eligibilityToken,
      eventId: "wrong-auth-event",
      eventType: "impression"
    }
  });
  assert.equal(wrongAuthentication.status, 403);

  const expiredToken = createAdministrativeCampaignEligibilityToken({
    campaignId,
    revisionId,
    placementKey: "home.hero",
    platform: "web",
    appVersion: "0.1.0",
    subjectHash: "a".repeat(64),
    categoryId: null,
    authenticated: false,
    now: new Date(Date.now() - 10 * 60_000)
  });
  assert.throws(
    () => verifyAdministrativeCampaignEligibilityToken(expiredToken),
    /expired/
  );

  const eventBody = {
    eligibilityToken,
    eventId: "event-api-1",
    eventType: "impression"
  };
  const eventOne = await request(`/api/campaigns/${campaignId}/events`, {
    method: "POST",
    body: eventBody
  });
  assert.equal(eventOne.status, 201);
  assert.equal(eventOne.body.duplicate, false);
  const eventTwo = await request(`/api/campaigns/${campaignId}/events`, {
    method: "POST",
    body: eventBody
  });
  assert.equal(eventTwo.status, 200);
  assert.equal(eventTwo.body.duplicate, true);

  const eventConflict = await request(`/api/campaigns/${campaignId}/events`, {
    method: "POST",
    body: {
      eligibilityToken,
      eventId: "event-api-1",
      eventType: "click"
    }
  });
  assert.equal(eventConflict.status, 409);

  const wrongCampaignEvent = await request(`/api/campaigns/${new mongoose.Types.ObjectId()}/events`, {
    method: "POST",
    body: eventBody
  });
  assert.equal(wrongCampaignEvent.status, 403);

  const pause = await request(`/api/admin/campaigns/${campaignId}/pause`, {
    token: tokenFor(publisher),
    method: "POST"
  });
  assert.equal(pause.status, 200);
  assert.equal(pause.body.status, "paused");
  const resume = await request(`/api/admin/campaigns/${campaignId}/resume`, {
    token: tokenFor(publisher),
    method: "POST"
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.status, "published");

  const individualStop = await request(`/api/admin/campaigns/${campaignId}/emergency-stop`, {
    token: tokenFor(publisher),
    method: "POST"
  });
  assert.equal(individualStop.status, 200);
  assert.equal(individualStop.body.emergencyStopped, true);
  const stoppedPublic = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0" }
  });
  assert.deepEqual(stoppedPublic.body.campaigns, []);

  const resumeAfterStop = await request(`/api/admin/campaigns/${campaignId}/resume`, {
    token: tokenFor(publisher),
    method: "POST"
  });
  assert.equal(resumeAfterStop.status, 200);
  assert.equal(resumeAfterStop.body.emergencyStopped, false);

  const globalStop = await request("/api/admin/campaigns/emergency-stop", {
    token: tokenFor(publisher),
    method: "PUT",
    body: { enabled: true, reason: "Emergency API verification" }
  });
  assert.equal(globalStop.status, 200);
  assert.equal(globalStop.body.enabled, true);
  const globallyStopped = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0" }
  });
  assert.equal(globallyStopped.body.emergencyStopped, true);
  assert.deepEqual(globallyStopped.body.campaigns, []);
  const stoppedConfig = await request("/api/campaigns/config");
  assert.equal(stoppedConfig.body.emergencyStopped, true);

  const globalResume = await request("/api/admin/campaigns/emergency-stop", {
    token: tokenFor(publisher),
    method: "PUT",
    body: { enabled: false }
  });
  assert.equal(globalResume.status, 200);
  assert.equal(globalResume.body.enabled, false);

  const placementsList = await request("/api/admin/campaigns/placements", {
    token: tokenFor(placementsAdmin)
  });
  assert.equal(placementsList.status, 200);
  assert.ok(placementsList.body.some(({ key }) => key === "home.hero"));

  const placementUpdate = await request("/api/admin/campaigns/placements/home.hero", {
    token: tokenFor(placementsAdmin),
    method: "PUT",
    body: { maxPerPage: 2 }
  });
  assert.equal(placementUpdate.status, 200);
  assert.equal(placementUpdate.body.maxPerPage, 2);

  const preview = await request(`/api/admin/campaigns/${campaignId}/preview?revisionId=${revisionId}`, {
    token: tokenFor(reader)
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.revision._id, revisionId);

  const duplicate = await request(`/api/admin/campaigns/${campaignId}/duplicate`, {
    token: tokenFor(writer),
    method: "POST",
    body: { key: `api-campaign-copy-${suffix}` }
  });
  assert.equal(duplicate.status, 201);
  assert.equal(duplicate.body.status, "draft");
  const duplicateId = duplicate.body._id;

  const restore = await request(`/api/admin/campaigns/${campaignId}/revisions/${revisionId}/restore`, {
    token: tokenFor(writer),
    method: "POST",
    body: { changeSummary: "Restore API revision" }
  });
  assert.equal(restore.status, 201);
  assert.equal(restore.body.version, 2);

  const list = await request("/api/admin/campaigns?page=1&limit=1&q=api-campaign&sort=priority", {
    token: tokenFor(reader)
  });
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 1);
  assert.equal(list.body.pagination.limit, 1);

  const archive = await request(`/api/admin/campaigns/${duplicateId}/archive`, {
    token: tokenFor(publisher),
    method: "POST"
  });
  assert.equal(archive.status, 400);

  const injection = await request("/api/admin/campaigns", {
    token: tokenFor(reader),
    method: "GET",
    headers: { "X-Test": "ignored" }
  });
  assert.equal(injection.status, 200);

  const auditCount = await AdminAuditLog.countDocuments({
    resourceType: "admin_campaign",
    resourceId: campaignId
  });
  assert.ok(auditCount >= 8);
  const campaignAudit = await request(`/api/admin/campaigns/${campaignId}/audit?page=1&limit=10`, {
    token: tokenFor(reader)
  });
  assert.equal(campaignAudit.status, 200);
  assert.ok(campaignAudit.body.items.length > 0);
  assert.equal(campaignAudit.body.items[0].resourceId, campaignId);

  const summary = await request("/api/admin/campaigns/summary", {
    token: tokenFor(reader)
  });
  assert.equal(summary.status, 200);
  assert.equal(summary.body.total, 2);
  assert.equal(summary.body.draft, 1);
  assert.ok(await AdminAuditLog.exists({
    resourceType: "admin_campaign",
    resourceId: duplicateId,
    result: "failure"
  }));

  const rateLimitResponses = [];
  for (let index = 0; index < 61; index++) {
    rateLimitResponses.push(await request("/api/campaigns/eligible", {
      method: "POST",
      body: {},
      headers: { "X-Forwarded-For": "198.51.100.42" }
    }));
  }
  assert.equal(rateLimitResponses.slice(0, 60).every(({ status }) => status === 400), true);
  assert.equal(rateLimitResponses[60].status, 429);

  const state = await AdminCampaign.findById(campaignId).lean();
  assert.equal(state.status, "published");
  assert.equal(state.emergencyStopped, false);
  assert.equal(await AdminCampaign.countDocuments({ _id: duplicateId }), 1);
});
