import test from "node:test";
import assert from "node:assert/strict";
import { getEventId } from "../src/lib/campaignEventIds.js";

test("campaign event IDs remain stable per delivery and differ for a new reservation", () => {
  const firstDelivery = { id: "campaign-1", eligibilityToken: "token-a" };
  const renewedDelivery = { id: "campaign-1", eligibilityToken: "token-b" };
  const impressionId = getEventId(firstDelivery, "impression");

  assert.equal(getEventId(firstDelivery, "impression"), impressionId);
  assert.notEqual(getEventId(firstDelivery, "click"), impressionId);
  assert.notEqual(getEventId(renewedDelivery, "impression"), impressionId);
});
