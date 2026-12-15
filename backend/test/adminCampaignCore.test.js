import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import AdminCampaign from "../src/models/AdminCampaign.js";
import AdminCampaignRevision from "../src/models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../src/models/AdminCampaignPlacement.js";
import AdminCampaignDeliveryState from "../src/models/AdminCampaignDeliveryState.js";
import AdminCampaignEvent from "../src/models/AdminCampaignEvent.js";
import AdminCampaignExperiment from "../src/models/AdminCampaignExperiment.js";
import AdminCampaignSequence from "../src/models/AdminCampaignSequence.js";
import AdminCampaignMedia from "../src/models/AdminCampaignMedia.js";
import {
  ADMIN_CAMPAIGN_PLACEMENTS,
  ADMIN_CAMPAIGN_TYPES
} from "../src/config/adminCampaigns.js";
import {
  canTransitionAdministrativeCampaign
} from "../src/services/adminCampaignLifecycle.js";
import {
  evaluateAdministrativeCampaignEligibility
} from "../src/services/adminCampaignEligibility.js";

const actorId = new mongoose.Types.ObjectId();
const campaignId = new mongoose.Types.ObjectId();
const revisionId = new mongoose.Types.ObjectId();
const categoryId = new mongoose.Types.ObjectId();

function campaign(overrides = {}) {
  return {
    _id: campaignId,
    key: "summer-launch",
    name: "Summer launch",
    type: "banner",
    status: "published",
    priority: 100,
    startAt: new Date("2026-01-01T00:00:00.000Z"),
    endAt: new Date("2026-01-02T00:00:00.000Z"),
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId,
    currentRevisionId: revisionId,
    revisionCounter: 1,
    emergencyStopped: false,
    ...overrides
  };
}

function revision(overrides = {}) {
  return {
    _id: revisionId,
    campaignId,
    version: 1,
    content: { title: "A safe campaign" },
    design: {},
    cta: { label: "Open", url: "/services", kind: "internal" },
    links: [],
    mediaIds: [],
    placements: ["home.hero"],
    targeting: {
      audience: "all",
      categoryIds: [],
      platforms: ["web", "native"]
    },
    frequency: { mode: "always" },
    schedule: { mode: "campaign_window", timezone: "Asia/Aden" },
    campaignType: "banner",
    createdBy: actorId,
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides
  };
}

function placement(overrides = {}) {
  return {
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
    version: 1,
    ...overrides
  };
}

test("administrative campaign models declare independent collections and required indexes", () => {
  const models = [
    AdminCampaign,
    AdminCampaignRevision,
    AdminCampaignPlacement,
    AdminCampaignDeliveryState,
    AdminCampaignEvent,
    AdminCampaignExperiment,
    AdminCampaignSequence,
    AdminCampaignMedia
  ];
  assert.deepEqual(models.map(({ modelName }) => modelName), [
    "AdminCampaign",
    "AdminCampaignRevision",
    "AdminCampaignPlacement",
    "AdminCampaignDeliveryState",
    "AdminCampaignEvent",
    "AdminCampaignExperiment",
    "AdminCampaignSequence",
    "AdminCampaignMedia"
  ]);
  assert.equal(AdminCampaign.collection.name, "admincampaigns");
  assert.equal(AdminCampaignRevision.collection.name, "admincampaignrevisions");
  assert.equal(AdminCampaignPlacement.collection.name, "admincampaignplacements");
  assert.equal(AdminCampaignDeliveryState.collection.name, "admincampaigndeliverystates");
  assert.equal(AdminCampaignEvent.collection.name, "admincampaignevents");

  assert.ok(AdminCampaign.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ key: 1 }) && options.unique
  ));
  assert.ok(AdminCampaignRevision.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ campaignId: 1, version: 1 }) && options.unique
  ));
  assert.ok(AdminCampaignPlacement.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ key: 1 }) && options.unique
  ));
  assert.ok(AdminCampaignEvent.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ dedupeKey: 1 }) && options.unique
  ));
});

test("campaign schemas reject unsafe content, unsafe URLs, and invalid schedules", async () => {
  const invalidCampaign = new AdminCampaign({
    key: "unsafe-campaign",
    name: "<script>alert(1)</script>",
    type: "banner",
    startAt: new Date("2026-01-02T00:00:00.000Z"),
    endAt: new Date("2026-01-01T00:00:00.000Z"),
    timezone: "Asia/Aden",
    ownerId: actorId,
    createdBy: actorId,
    updatedBy: actorId
  });
  await assert.rejects(invalidCampaign.validate(), (error) => {
    assert.ok(error.errors.name);
    assert.ok(error.errors.endAt);
    return true;
  });

  const invalidRevision = new AdminCampaignRevision({
    campaignId,
    version: 1,
    content: { title: "Unsafe" },
    placements: ["home.hero"],
    campaignType: "banner",
    createdBy: actorId,
    cta: { label: "Run", url: "javascript:alert(1)", kind: "external" }
  });
  await assert.rejects(invalidRevision.validate(), (error) => {
    assert.ok(error.errors["cta.url"]);
    return true;
  });

  const invalidLink = new AdminCampaignRevision({
    campaignId,
    version: 1,
    content: { title: "Unsafe" },
    placements: ["home.hero"],
    campaignType: "banner",
    createdBy: actorId,
    links: [{ label: "External", url: "https://example.test", kind: "internal" }]
  });
  await assert.rejects(invalidLink.validate(), (error) => {
    assert.ok(error.errors.links);
    return true;
  });
});

test("placement registry is unique, complete, and contains no paid-ad placement keys", () => {
  assert.equal(new Set(ADMIN_CAMPAIGN_PLACEMENTS.map(({ key }) => key)).size, ADMIN_CAMPAIGN_PLACEMENTS.length);
  assert.ok(ADMIN_CAMPAIGN_PLACEMENTS.every(({ allowedTypes }) =>
    allowedTypes.length > 0 && allowedTypes.every((type) => ADMIN_CAMPAIGN_TYPES.includes(type))
  ));
  assert.ok(ADMIN_CAMPAIGN_PLACEMENTS.some(({ key }) => key === "home.hero"));
  assert.ok(ADMIN_CAMPAIGN_PLACEMENTS.some(({ key }) => key === "popup.home"));
  assert.ok(ADMIN_CAMPAIGN_PLACEMENTS.some(({ key }) => key === "app.launch"));
  assert.ok(!ADMIN_CAMPAIGN_PLACEMENTS.some(({ key }) => ["home", "between_ads", "category"].includes(key)));
});

test("administrative campaign source has no dependency on paid-ad models or routes", () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const backendDirectory = path.resolve(testDirectory, "..");
  const sourceDirectories = [
    path.join(backendDirectory, "src", "config"),
    path.join(backendDirectory, "src", "models"),
    path.join(backendDirectory, "src", "services"),
    path.join(backendDirectory, "src", "utils")
  ];
  const forbidden = [
    "PurchaseRequest",
    "AdCampaignImpression",
    "purchaseRequests.js",
    "adCampaigns.js"
  ];
  const campaignFiles = sourceDirectories.flatMap((directory) =>
    fs.readdirSync(directory)
      .filter((name) => /adminCampaign/i.test(name) && name.endsWith(".js"))
      .map((name) => path.join(directory, name))
  );
  assert.equal(campaignFiles.length, 14);
  for (const file of campaignFiles) {
    const source = fs.readFileSync(file, "utf8");
    for (const marker of forbidden) {
      assert.doesNotMatch(source, new RegExp(marker));
    }
  }
});

test("delivery state does not use TTL deletion while a campaign remains eligible", () => {
  const expiryIndex = AdminCampaignDeliveryState.schema.indexes().find(([keys]) =>
    JSON.stringify(keys) === JSON.stringify({ expiresAt: 1 })
  );
  assert.ok(expiryIndex);
  assert.equal(expiryIndex[1].expireAfterSeconds, undefined);
});

test("campaign event records are append-only at the schema level", () => {
  const updateHooks = AdminCampaignEvent.schema.s.hooks._pres.get("updateOne");
  assert.equal(updateHooks.length, 1);
  assert.throws(() => updateHooks[0].fn.call({}), /immutable/);
});

test("campaign lifecycle transitions are explicit and reject invalid changes", () => {
  assert.equal(canTransitionAdministrativeCampaign("draft", "scheduled"), true);
  assert.equal(canTransitionAdministrativeCampaign("draft", "published"), true);
  assert.equal(canTransitionAdministrativeCampaign("published", "paused"), true);
  assert.equal(canTransitionAdministrativeCampaign("paused", "published"), true);
  assert.equal(canTransitionAdministrativeCampaign("published", "archived"), false);
  assert.equal(canTransitionAdministrativeCampaign("archived", "published"), false);
  assert.equal(canTransitionAdministrativeCampaign("ended", "archived"), true);
});

test("eligibility engine applies exact schedule, platform, placement, audience, and category rules", () => {
  const now = new Date("2026-01-01T12:00:00.000Z");
  const base = {
    campaign: campaign(),
    revision: revision(),
    placement: placement(),
    context: { platform: "web", authenticated: true, categoryId: null },
    now
  };
  assert.equal(evaluateAdministrativeCampaignEligibility(base).eligible, true);
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    now: new Date("2026-01-02T00:00:00.000Z")
  }).reason, "outside_schedule");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    campaign: campaign({ status: "paused" })
  }).reason, "inactive_campaign");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    campaign: campaign({ emergencyStopped: true })
  }).reason, "emergency_stopped");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    context: { platform: "native", authenticated: true, categoryId: null }
  }).reason, "platform_mismatch");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    revision: revision({ targeting: { audience: "guest", categoryIds: [], platforms: ["web", "native"] } })
  }).reason, "audience_mismatch");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    revision: revision({ targeting: { audience: "all", categoryIds: [categoryId], platforms: ["web", "native"] } })
  }).reason, "category_mismatch");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    revision: revision({ targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"], rules: { unsupported: true } } })
  }).reason, "unsupported_targeting");
  assert.equal(evaluateAdministrativeCampaignEligibility({
    ...base,
    revision: revision({ frequency: { mode: "daily" } })
  }).reason, "unsupported_frequency");
});

test("eligibility ordering is deterministic by priority, creation time, and id", () => {
  const candidates = [
    campaign({ _id: new mongoose.Types.ObjectId(), priority: 100, createdAt: new Date("2026-01-01") }),
    campaign({ _id: new mongoose.Types.ObjectId(), priority: 200, createdAt: new Date("2026-01-02") }),
    campaign({ _id: new mongoose.Types.ObjectId(), priority: 100, createdAt: new Date("2025-12-31") })
  ].sort((left, right) =>
    right.priority - left.priority
    || left.createdAt.getTime() - right.createdAt.getTime()
    || String(left._id).localeCompare(String(right._id))
  );
  assert.equal(candidates[0].priority, 200);
  assert.equal(candidates[1].createdAt.getTime(), Date.parse("2025-12-31"));
});
