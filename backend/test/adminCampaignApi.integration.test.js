import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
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
    { default: AdminCampaignDeliveryReservation },
    { default: AdminCampaignFrequencyState },
    { default: AdminCampaignAttentionState },
    { default: AdminCampaignAttentionSettings },
    { default: AdminCampaignAudience },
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
    import("../src/models/AdminCampaignDeliveryReservation.js"),
    import("../src/models/AdminCampaignFrequencyState.js"),
    import("../src/models/AdminCampaignAttentionState.js"),
    import("../src/models/AdminCampaignAttentionSettings.js"),
    import("../src/models/AdminCampaignAudience.js"),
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
    AdminCampaignDeliveryReservation.syncIndexes(),
    AdminCampaignFrequencyState.syncIndexes(),
    AdminCampaignAttentionState.syncIndexes(),
    AdminCampaignAttentionSettings.syncIndexes(),
    AdminCampaignAudience.syncIndexes(),
    AdminCampaignEvent.syncIndexes(),
    AdminCampaignExperiment.syncIndexes(),
    AdminCampaignSequence.syncIndexes(),
    AdminCampaignMedia.syncIndexes(),
    AdminCampaignEmergencyState.syncIndexes()
  ]);

  const app = express();
  app.set("trust proxy", 1);
  app.use(cookieParser());
  app.use(express.json({ limit: "10kb" }));
  app.use("/api/admin/campaigns", adminCampaignRouter);
  app.use("/api/campaigns", campaignRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const suffix = `${process.pid}-${Date.now()}`;
  let campaignCookies = "";
  let pageViewCounter = 0;
  const nextPageViewId = () => `test-page-view-${suffix}-${++pageViewCounter}`;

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
        ...(campaignCookies ? { Cookie: campaignCookies } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8_000)
    });
    const setCookie = response.headers.get("set-cookie") || "";
    const cookieMatches = [...setCookie.matchAll(/(souqak_campaign_(?:visitor|session))=([^;,\s]+)/g)];
    if (cookieMatches.length) {
      const values = new Map(campaignCookies.split("; ").filter(Boolean).map((entry) => {
        const [name, ...parts] = entry.split("=");
        return [name, parts.join("=")];
      }));
      cookieMatches.forEach(([, name, value]) => values.set(name, value));
      campaignCookies = [...values].map(([name, value]) => `${name}=${value}`).join("; ");
    }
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
      frequency: { mode: "once_per_revision", maxCount: 1 },
      schedule: { mode: "campaign_window", timezone: "Asia/Aden" },
      changeSummary: "Initial API revision"
    }
  });
  assert.equal(revisionCreate.status, 201, JSON.stringify(revisionCreate.body));
  assert.equal(revisionCreate.body.frequency?.mode, "once_per_revision", JSON.stringify(revisionCreate.body));
  const revisionId = revisionCreate.body._id;
  const revisionsBeforeAudience = await request(`/api/admin/campaigns/${campaignId}/revisions`, {
    token: tokenFor(reader)
  });
  assert.equal(
    revisionsBeforeAudience.body.find(({ _id }) => _id === revisionId)?.frequency?.mode,
    "once_per_revision",
    JSON.stringify(revisionsBeforeAudience.body)
  );

  const audienceRules = {
    version: 1,
    kind: "group",
    operator: "and",
    conditions: [{
      kind: "condition",
      field: "authState",
      operator: "eq",
      value: "authenticated"
    }]
  };
  const audienceCreate = await request("/api/admin/campaigns/audiences", {
    token: tokenFor(administrator),
    method: "POST",
    body: { name: "Saved audience", description: "API regression audience", rules: audienceRules }
  });
  assert.equal(audienceCreate.status, 201, JSON.stringify(audienceCreate.body));
  const audienceId = audienceCreate.body.audienceId;
  assert.equal(audienceCreate.body.version, 1);

  const audienceUpdate = await request(`/api/admin/campaigns/audiences/${audienceId}`, {
    token: tokenFor(administrator),
    method: "PATCH",
    body: {
      name: "Updated saved audience",
      description: "A new immutable version",
      rules: {
        ...audienceRules,
        conditions: [{
          ...audienceRules.conditions[0],
          value: "guest"
        }]
      }
    }
  });
  assert.equal(audienceUpdate.status, 201, JSON.stringify(audienceUpdate.body));
  assert.equal(audienceUpdate.body.version, 2);

  const attachAudience = await request(`/api/admin/campaigns/${campaignId}/revisions/${revisionId}`, {
    token: tokenFor(administrator),
    method: "PATCH",
    body: {
      targeting: {
        audience: "all",
        categoryIds: [],
        platforms: ["web"],
        savedAudience: { audienceId, version: 1 }
      }
    }
  });
  assert.equal(attachAudience.status, 200, JSON.stringify(attachAudience.body));
  assert.deepEqual(attachAudience.body.targeting.rules, audienceRules);
  assert.equal(String(attachAudience.body.targeting.savedAudience.audienceId), audienceId);
  assert.equal(attachAudience.body.targeting.savedAudience.version, 1);
  const revisionsAfterAudience = await request(`/api/admin/campaigns/${campaignId}/revisions`, {
    token: tokenFor(reader)
  });
  assert.equal(
    revisionsAfterAudience.body.find(({ _id }) => _id === revisionId)?.frequency?.mode,
    "once_per_revision",
    JSON.stringify(revisionsAfterAudience.body)
  );

  const audienceDetails = await request(`/api/admin/campaigns/audiences/${audienceId}`, {
    token: tokenFor(reader)
  });
  assert.equal(audienceDetails.status, 200);
  assert.equal(audienceDetails.body.versions.length, 2);
  assert.equal(audienceDetails.body.links.length, 1);
  const archiveLinkedAudience = await request(`/api/admin/campaigns/audiences/${audienceId}/archive`, {
    token: tokenFor(administrator),
    method: "POST"
  });
  assert.equal(archiveLinkedAudience.status, 409);

  const crossCampaignPatch = await request(`/api/admin/campaigns/${new mongoose.Types.ObjectId()}/revisions/${revisionId}`, {
    token: tokenFor(administrator),
    method: "PATCH",
    body: { changeSummary: "Cross-campaign mutation" }
  });
  assert.equal(crossCampaignPatch.status, 404);

  const draftPublic = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
  });
  assert.equal(draftPublic.status, 200);
  assert.deepEqual(draftPublic.body.campaigns, []);

  const config = await request("/api/campaigns/config");
  assert.equal(config.status, 200);
  assert.equal(config.body.apiVersion, 1);
  assert.equal(config.body.emergencyStopped, false);

  const invalidVersion = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "javascript:alert(1)", pageViewId: nextPageViewId() }
  });
  assert.equal(invalidVersion.status, 400);

  const publish = await request(`/api/admin/campaigns/${campaignId}/publish`, {
    token: tokenFor(publisher),
    method: "POST",
    body: { revisionId }
  });
  assert.equal(publish.status, 200);

  const calendar = await request(
    `/api/admin/campaigns/calendar?from=${encodeURIComponent(new Date(startAt.getTime() - 60_000).toISOString())}&to=${encodeURIComponent(new Date(endAt.getTime() + 60_000).toISOString())}`,
    { token: tokenFor(reader) }
  );
  assert.equal(calendar.status, 200, JSON.stringify(calendar.body));
  assert.equal(calendar.body.items.some((item) => item.id === campaignId), true);

  const attentionSettings = await request("/api/admin/campaigns/attention-settings", {
    token: tokenFor(reader)
  });
  assert.equal(attentionSettings.status, 200);
  assert.equal(Number.isInteger(attentionSettings.body.maxCampaignsPerPage), true);
  const attentionUpdate = await request("/api/admin/campaigns/attention-settings", {
    token: tokenFor(administrator),
    method: "PUT",
    body: {
      maxCampaignsPerPage: 3,
      maxPopupsPerDay: 1,
      maxPopupsPerSession: 1,
      minPopupIntervalMinutes: 0
    }
  });
  assert.equal(attentionUpdate.status, 200, JSON.stringify(attentionUpdate.body));
  assert.equal(attentionUpdate.body.maxCampaignsPerPage, 3);
  assert.equal(attentionUpdate.body.maxPopupsPerDay, 1);

  const popupCampaign = await request("/api/admin/campaigns", {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      key: `api-popup-${suffix}`,
      name: "API popup campaign",
      type: "popup",
      startAt,
      endAt,
      timezone: "Asia/Aden"
    }
  });
  assert.equal(popupCampaign.status, 201, JSON.stringify(popupCampaign.body));
  const popupRevision = await request(`/api/admin/campaigns/${popupCampaign.body._id}/revisions`, {
    token: tokenFor(administrator),
    method: "POST",
    body: {
      content: { title: "Popup attention test" },
      design: { theme: "adaptive", layout: "modal" },
      cta: { label: "Open", url: "/wallet", kind: "internal" },
      placements: ["popup.home"],
      targeting: { audience: "authenticated", categoryIds: [], platforms: ["web"] },
      frequency: { mode: "always" },
      schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
    }
  });
  assert.equal(popupRevision.status, 201, JSON.stringify(popupRevision.body));
  const popupPublish = await request(`/api/admin/campaigns/${popupCampaign.body._id}/publish`, {
    token: tokenFor(publisher),
    method: "POST",
    body: { revisionId: popupRevision.body._id }
  });
  assert.equal(popupPublish.status, 200, JSON.stringify(popupPublish.body));

  const popupPageViewId = nextPageViewId();
  const popupEligible = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: { placementKey: "popup.home", platform: "web", appVersion: "0.1.0", pageViewId: popupPageViewId }
  });
  assert.equal(popupEligible.status, 200);
  assert.equal(popupEligible.body.campaigns.length, 1);
  const popupSecondPending = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: { placementKey: "popup.home", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
  });
  assert.deepEqual(popupSecondPending.body.campaigns, []);
  const popupImpression = await request(`/api/campaigns/${popupCampaign.body._id}/events`, {
    token: tokenFor(ordinary),
    method: "POST",
    body: {
      eligibilityToken: popupEligible.body.campaigns[0].eligibilityToken,
      eventId: "popup-budget-impression",
      eventType: "impression"
    }
  });
  assert.equal(popupImpression.status, 201, JSON.stringify(popupImpression.body));
  const popupDailyBudgetExceeded = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: { placementKey: "popup.home", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
  });
  assert.deepEqual(popupDailyBudgetExceeded.body.campaigns, []);

  const eligibleGuest = await request("/api/campaigns/eligible", {
    method: "POST",
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
  });
  assert.equal(eligibleGuest.status, 200);
  assert.deepEqual(eligibleGuest.body.campaigns, []);

  const eligiblePageViewId = nextPageViewId();
  const eligible = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: {
      placementKey: "home.hero",
      platform: "web",
      appVersion: "0.1.0",
      pageViewId: eligiblePageViewId,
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

  const reservedAgain = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: {
      placementKey: "home.hero",
      platform: "web",
      appVersion: "0.1.0",
      pageViewId: nextPageViewId()
    }
  });
  assert.deepEqual(reservedAgain.body.campaigns, []);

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
    reservationId: "expired-reservation",
    placementKey: "home.hero",
    platform: "web",
    appVersion: "0.1.0",
    subjectHash: "a".repeat(64),
    sessionHash: "b".repeat(64),
    pageViewKey: "c".repeat(64),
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
    token: tokenFor(ordinary),
    method: "POST",
    body: eventBody
  });
  assert.equal(eventOne.status, 201);
  assert.equal(eventOne.body.duplicate, false);
  const eventTwo = await request(`/api/campaigns/${campaignId}/events`, {
    token: tokenFor(ordinary),
    method: "POST",
    body: eventBody
  });
  assert.equal(eventTwo.status, 200);
  assert.equal(eventTwo.body.duplicate, true);

  const frequencyLimited = await request("/api/campaigns/eligible", {
    token: tokenFor(ordinary),
    method: "POST",
    body: {
      placementKey: "home.hero",
      platform: "web",
      appVersion: "0.1.0",
      pageViewId: nextPageViewId()
    }
  });
  assert.deepEqual(frequencyLimited.body.campaigns, []);

  const eventConflict = await request(`/api/campaigns/${campaignId}/events`, {
    token: tokenFor(ordinary),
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
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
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
    body: { placementKey: "home.hero", platform: "web", appVersion: "0.1.0", pageViewId: nextPageViewId() }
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
  assert.equal(summary.body.total, 3);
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
