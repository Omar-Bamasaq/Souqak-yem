import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAdministrativeCampaignRules,
  getAdministrativeCampaignRuleReferences,
  validateAdministrativeCampaignRules
} from "../src/utils/adminCampaignTargeting.js";
import {
  getAdministrativeCampaignFrequencyBucket,
  validateAdministrativeCampaignFrequency
} from "../src/utils/adminCampaignFrequency.js";
import {
  getAdministrativeCampaignPeriodKey,
  isWithinAdministrativeCampaignSchedule,
  validateAdministrativeCampaignSchedule
} from "../src/utils/adminCampaignSchedule.js";

const group = (operator, conditions) => ({ kind: "group", operator, conditions });
const condition = (field, operator, value) => ({ kind: "condition", field, operator, value });

test("campaign targeting validates bounded nested rule groups and rejects unknown fields", () => {
  const rules = {
    version: 1,
    ...group("and", [
      condition("authState", "eq", "authenticated"),
      group("or", [
        condition("role", "in", ["seller", "buyer"]),
        condition("accountAgeDays", "between", [30, 365])
      ])
    ])
  };
  assert.equal(validateAdministrativeCampaignRules(rules), null);
  assert.match(validateAdministrativeCampaignRules({
    version: 1,
    ...group("and", [condition("ignoredField", "eq", "x")])
  }), /unsupported|Invalid/);
  assert.match(validateAdministrativeCampaignRules({
    version: 1,
    ...group("and", Array.from({ length: 3 }, () =>
      group("and", Array.from({ length: 10 }, () => condition("authState", "eq", "guest")))
    ))
  }), /30 conditions/);
});

test("campaign targeting evaluates server-derived user, store, browsing and history context", () => {
  const now = new Date("2025-02-01T12:00:00Z");
  const context = {
    authenticated: true,
    user: {
      role: "seller",
      createdAt: new Date("2024-01-01T00:00:00Z"),
      lastSeen: new Date("2025-01-20T00:00:00Z"),
      verificationStatus: "verified",
      isVerifiedSeller: true
    },
    storeTypes: ["family-production"],
    cityId: "aaaaaaaaaaaaaaaaaaaaaaaa",
    governorateId: "bbbbbbbbbbbbbbbbbbbbbbbb",
    categoryId: "cccccccccccccccccccccccc",
    platform: "native",
    os: "android",
    appVersion: "1.12.0",
    placementKey: "home.services",
    surface: "home",
    seenCampaignIds: new Set(["dddddddddddddddddddddddd"]),
    clickedCampaignIds: new Set(),
    now
  };
  const rules = {
    version: 1,
    ...group("and", [
      condition("authState", "eq", "authenticated"),
      condition("role", "eq", "seller"),
      condition("hasStore", "eq", true),
      condition("storeType", "eq", "family-production"),
      condition("cityId", "not_in", ["eeeeeeeeeeeeeeeeeeeeeeee"]),
      condition("platform", "eq", "android"),
      condition("appVersion", "gte", "1.10.0"),
      condition("surface", "eq", "home"),
      condition("campaignSeen", "eq", {
        campaignId: "dddddddddddddddddddddddd",
        expected: true
      })
    ])
  };
  assert.equal(evaluateAdministrativeCampaignRules(rules, context), true);
  assert.equal(evaluateAdministrativeCampaignRules(rules, { ...context, cityId: null }), true);
  assert.equal(evaluateAdministrativeCampaignRules(rules, { ...context, authenticated: false }), false);
  assert.equal(evaluateAdministrativeCampaignRules(rules, { ...context, appVersion: "1.2.0" }), false);
});

test("campaign targeting returns only validated reference identifiers", () => {
  const references = getAdministrativeCampaignRuleReferences(group("and", [
    condition("cityId", "in", ["aaaaaaaaaaaaaaaaaaaaaaaa"]),
    condition("campaignClicked", "eq", {
      campaignId: "BBBBBBBBBBBBBBBBBBBBBBBB",
      expected: false
    })
  ]));
  assert.deepEqual([...references.cityIds], ["aaaaaaaaaaaaaaaaaaaaaaaa"]);
  assert.deepEqual([...references.campaignIds], ["bbbbbbbbbbbbbbbbbbbbbbbb"]);
});

test("weekly schedules respect timezone, weekday boundaries and overnight windows", () => {
  const daytime = {
    mode: "weekly",
    timezone: "Asia/Aden",
    daysOfWeek: [1],
    timeWindows: [{ start: "09:00", end: "17:00" }]
  };
  assert.equal(validateAdministrativeCampaignSchedule(daytime), null);
  assert.equal(isWithinAdministrativeCampaignSchedule({
    schedule: daytime,
    now: new Date("2025-01-06T07:00:00Z")
  }), true);
  assert.equal(isWithinAdministrativeCampaignSchedule({
    schedule: daytime,
    now: new Date("2025-01-06T15:00:00Z")
  }), false);

  const overnight = {
    mode: "weekly",
    timezone: "Asia/Aden",
    daysOfWeek: [1],
    timeWindows: [{ start: "22:00", end: "02:00" }]
  };
  assert.equal(isWithinAdministrativeCampaignSchedule({
    schedule: overnight,
    now: new Date("2025-01-06T22:30:00Z")
  }), true);
  assert.equal(isWithinAdministrativeCampaignSchedule({
    schedule: overnight,
    now: new Date("2025-01-06T20:30:00Z")
  }), true);
  assert.match(validateAdministrativeCampaignSchedule({
    ...daytime,
    timeWindows: [{ start: "09:00", end: "09:00" }]
  }), /different valid/);
  assert.equal(isWithinAdministrativeCampaignSchedule({
    schedule: { mode: "weekly", timezone: "Unknown/Timezone", daysOfWeek: [1] },
    now: new Date()
  }), false);
});

test("frequency policies produce bounded daily, weekly, app and session windows", () => {
  const now = new Date("2025-01-06T21:30:00Z");
  assert.deepEqual(
    getAdministrativeCampaignFrequencyBucket({
      frequency: { mode: "daily", maxCount: 2 },
      now,
      timezone: "Asia/Aden"
    }),
    { mode: "daily", periodKey: "2025-01-07", maxCount: 2, cooldownMs: 0 }
  );
  assert.equal(getAdministrativeCampaignFrequencyBucket({
    frequency: { mode: "weekly", maxCount: 3 },
    now,
    timezone: "Asia/Aden"
  }).periodKey, "2025-01-06");
  assert.equal(getAdministrativeCampaignFrequencyBucket({
    frequency: { mode: "once_per_app_version" },
    now
  }), null);
  assert.equal(getAdministrativeCampaignFrequencyBucket({
    frequency: { mode: "once_per_app_version" },
    appVersion: "1.0.0",
    now
  }).periodKey, "1.0.0");
  assert.equal(getAdministrativeCampaignFrequencyBucket({
    frequency: { mode: "per_session" },
    sessionHash: "session-hash",
    now
  }).periodKey, "session-hash");
  assert.match(validateAdministrativeCampaignFrequency({ mode: "daily", maxCount: 0 }), /between 1 and 50/);
  assert.equal(getAdministrativeCampaignPeriodKey("daily", now, "Asia/Aden"), "2025-01-07");
});
