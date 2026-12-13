import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";
import { startReplica } from "../testSupport/studioReplica.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;
test("placement priority precedes pagination and respects search filters and expiry", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90000
}, async (t) => {
  process.env.JWT_ACCESS_SECRET = "placement-priority-test-access-key";
  process.env.JWT_REFRESH_SECRET = "placement-priority-test-refresh-key";
  await startReplica(t, executable);
  const [
    { default: adsRouter }, { default: storesRouter },
    { default: Ad }, { default: Plan }, { default: PurchaseRequest },
    { default: SmartSearchService }, { default: ListingAttributeValue }
  ] = await Promise.all([
    import("../src/routes/ads.js"), import("../src/routes/stores.js"),
    import("../src/models/Ad.js"), import("../src/models/Plan.js"), import("../src/models/PurchaseRequest.js"),
    import("../src/services/smartSearchService.js"), import("../src/models/ListingAttributeValue.js")
  ]);
  t.mock.method(SmartSearchService, "trackSearch", async () => {});
  const app = express();
  app.use("/api/ads", adsRouter);
  app.use("/api/stores", storesRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}/api`;

  const past = new Date("2000-01-01");
  const future = new Date("2100-01-01");
  const { insertedId: plan } = await Plan.collection.insertOne({ type: "featured" });
  const fixtures = [
    { name: "pinned-older", type: "placement" },
    { name: "pinned-newer", type: "placement" },
    { name: "expired", type: "placement", endsAt: past },
    { name: "banner", type: "interstitial" },
    { name: "featured", type: "featured", featured: true },
    { name: "ordinary" },
    { name: "scheduled", type: "placement", startsAt: new Date("2099-01-01") },
    { name: "outside-price", type: "placement", price: 500 },
    { name: "outside-currency", type: "placement", currency: "USD" },
    { name: "outside-query", type: "placement", title: "Boat" },
    { name: "hidden", type: "placement", isVisible: false }
  ];
  const ads = fixtures.map((fixture, index) => ({
    _id: new mongoose.Types.ObjectId(),
    title: fixture.title || `Bike ${fixture.name}`,
    slug: fixture.name,
    status: "approved",
    isVisible: fixture.isVisible ?? true,
    currency: fixture.currency || "YER",
    price: fixture.price || 50,
    images: ["fixture.webp"],
    featured: fixture.featured || false,
    expiresAt: future,
    publishedAt: new Date(Date.UTC(2020, 0, index + 1))
  }));
  await Ad.collection.insertMany(ads);
  const campaigns = fixtures.flatMap((fixture, index) => fixture.type ? [{
    status: "Approved",
    plan,
    product: ads[index]._id,
    campaign: {
      serviceType: fixture.type,
      isActive: true,
      startsAt: fixture.startsAt || past,
      endsAt: fixture.endsAt || future
    }
  }] : []);
  await PurchaseRequest.collection.insertMany([...campaigns, { ...campaigns[0], _id: new mongoose.Types.ObjectId() }]);

  const matched = [1, 0, 6, 5, 4, 3, 2].map((i) => String(ads[i]._id));
  const firstAfterExpiry = [6, 5].map((i) => String(ads[i]._id));
  const read = async (route, query = {}) => {
    const response = await fetch(`${origin}${route}?${new URLSearchParams(query)}`, {
      signal: AbortSignal.timeout(8000)
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const ids = ({ items }) => items.map(({ _id }) => _id);
  const home = await read("/ads", { placementPriority: true, limit: 20 });
  assert.deepEqual(ids(home).slice(0, 5), [9, 8, 7, 1, 0].map((i) => String(ads[i]._id)));
  assert.deepEqual(await read("/stores/discovery/verified"), { items: [], nextCursor: null });
  assert.deepEqual(ids(await read("/ads", { placementPriority: true, limit: 20 })), ids(home));
  const routes = ["/ads", "/ads/smart-search"];
  const query = { placementPriority: true, q: "Bike", maxPrice: 100, currency: "YER", limit: 2 };
  const firstPages = await Promise.all(routes.map(async (route) => {
    const first = await read(route, query);
    const pages = [first];
    for (let page = 2; page <= first.pages; page++) {
      pages.push(await read(route, { ...query, page, placementRevision: first.placementRevision }));
    }
    assert.deepEqual(pages.flatMap(ids), matched);
    return first;
  }));
  const featured = await read("/ads", { ...query, sort: "featured", limit: 20 });
  assert.deepEqual(ids(featured).slice(0, 3), [1, 0, 4].map((i) => String(ads[i]._id)));

  const attributeId = new mongoose.Types.ObjectId();
  await ListingAttributeValue.collection.insertMany([0, 5].map((i) => ({
    attributeId, listingId: ads[i]._id, value: "blue"
  })));
  for (const route of routes) {
    const filtered = await read(route, { ...query, [`attr_${attributeId}`]: "blue" });
    assert.deepEqual(ids(filtered), [0, 5].map((i) => String(ads[i]._id)));
  }

  await PurchaseRequest.collection.updateMany({ product: { $in: ads.slice(0, 2).map(({ _id }) => _id) } }, {
    $set: { "campaign.endsAt": new Date(Date.now() + 400) }
  });
  await new Promise((resolve) => setTimeout(resolve, 450));
  for (const [i, route] of routes.entries()) {
    const refreshed = await read(route, query);
    assert.deepEqual(ids(refreshed), firstAfterExpiry);
    const resumed = await read(route, { ...query, page: 2, placementRevision: firstPages[i].placementRevision });
    assert.equal(resumed.page, 1);
    assert.notEqual(resumed.placementRevision, firstPages[i].placementRevision);
    assert.deepEqual(ids(resumed), firstAfterExpiry);
  }
});
