import test from "node:test";
import assert from "node:assert/strict";
import {
  getServiceCampaignPlacement,
  isPaidPromotionPath,
  SERVICE_CAMPAIGN_ROUTES,
  PAID_PROMOTION_PATHS
} from "../serviceCampaignRoutes.js";

test("migrated service pages map to distinct campaign placements", () => {
  const keys = SERVICE_CAMPAIGN_ROUTES.map(({ key }) => key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.length >= 9);
  for (const { key, paths = [], prefixes = [] } of SERVICE_CAMPAIGN_ROUTES) {
    for (const route of paths) assert.equal(getServiceCampaignPlacement(route), key);
    for (const prefix of prefixes) assert.equal(getServiceCampaignPlacement(`${prefix}123`), key);
  }
});

test("service campaign routes preserve paid-ad promotion as an independent experience", () => {
  assert.equal(getServiceCampaignPlacement("/auctions/123"), "service.auctions");
  assert.equal(getServiceCampaignPlacement("/quote-requests/123"), "service.quote-requests");
  assert.equal(getServiceCampaignPlacement("/my-quote-offers"), "service.quote-requests");
  assert.equal(getServiceCampaignPlacement("/"), null);
  assert.equal(getServiceCampaignPlacement("/not-a-service"), null);
  assert.ok(PAID_PROMOTION_PATHS.every(isPaidPromotionPath));
  assert.equal(isPaidPromotionPath("/seller/subscriptions"), false);
});
