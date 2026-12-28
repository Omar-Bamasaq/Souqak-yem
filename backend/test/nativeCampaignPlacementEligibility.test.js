import assert from "node:assert/strict";
import test from "node:test";
import { ADMIN_CAMPAIGN_PLACEMENTS } from "../src/config/adminCampaigns.js";
import { evaluateAdministrativeCampaignEligibility } from "../src/services/adminCampaignEligibility.js";

const nativePlacements = ADMIN_CAMPAIGN_PLACEMENTS.filter(({ client, surface }) => client !== "web" && surface !== "push");
const now = new Date("2026-12-28T12:00:00Z");
const id = "0123456789abcdef01234567";
const categoryId = "0123456789abcdef01234568";

test("all 13 Native in-app placements apply the same publication, time, audience and targeting gates", async (t) => {
  assert.equal(nativePlacements.length, 13);
  for (const definition of nativePlacements) await t.test(definition.key, () => {
    const type = definition.allowedTypes[0];
    const placement = { ...definition, enabled: true };
    const campaign = {
      _id: id, currentRevisionId: id, status: "published", type,
      startAt: new Date(now.getTime() - 60_000), endAt: new Date(now.getTime() + 60_000),
      timezone: "Asia/Aden"
    };
    const revision = {
      _id: id, campaignId: id, campaignType: type, publishedAt: now, placements: [placement.key],
      schedule: { mode: "campaign_window" },
      targeting: {
        audience: "authenticated", categoryIds: [], platforms: ["native"],
        rules: { version: 1, kind: "group", operator: "and", conditions: [
          { kind: "condition", field: "platform", operator: "eq", value: "android" },
          { kind: "condition", field: "appVersion", operator: "gte", value: "2.0.0" },
        ] }
      }
    };
    const context = { authenticated: true, platform: "native", os: "android", appVersion: "2.1.0", categoryId };
    const check = (overrides = {}) => evaluateAdministrativeCampaignEligibility({ campaign, revision, placement, context, now, ...overrides });
    assert.equal(check().eligible, true);
    assert.equal(check({ context: { ...context, os: "ios" } }).reason, "targeting_rules_mismatch");
    assert.equal(check({ context: { ...context, authenticated: false } }).reason, "audience_mismatch");
    assert.equal(check({ now: campaign.endAt }).reason, "outside_schedule");
    assert.equal(check({ placement: { ...placement, enabled: false } }).reason, "placement_disabled");
    assert.equal(check({ campaign: { ...campaign, emergencyStopped: true } }).reason, "emergency_stopped");
    assert.equal(check({ revision: { ...revision, placements: [] } }).reason, "placement_not_in_revision");
  });
});
