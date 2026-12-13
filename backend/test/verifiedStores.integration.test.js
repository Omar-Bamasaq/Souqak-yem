import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";
import User from "../src/models/User.js";
import StoreProfile from "../src/models/StoreProfile.js";
import StoreSubscription from "../src/models/StoreSubscription.js";
import { startReplica } from "../testSupport/studioReplica.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;
test("public discovery returns only published storefronts with currently verified owners", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90000
}, async (t) => {
  process.env.JWT_ACCESS_SECRET = "verified-stores-integration-access-key";
  process.env.JWT_REFRESH_SECRET = "verified-stores-integration-refresh-key";
  await startReplica(t, executable);
  const { default: storesRouter } = await import("../src/routes/stores.js");
  const app = express();
  app.use("/api/stores", storesRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/stores/discovery/verified`;

  const past = new Date("2000-01-01");
  const future = new Date("2100-01-01");
  const fixtures = [
    { slug: "shop", logo: "logo.webp" },
    { slug: "family", storeType: "family-production", cover: "cover.webp" },
    { slug: "draft", status: "pending" },
    { slug: "suspended", status: "suspended" },
    { slug: "unverified", owner: { verificationStatus: "unverified", verified: true } },
    { slug: "expired-owner", owner: { verificationExpiryDate: past } },
    { slug: "disabled-owner", owner: { isDisabled: true } },
    { slug: "deleted-owner", owner: { isDeleted: true } },
    { slug: "expired-subscription", subscriptions: [{ status: "active", endDate: past }] },
    { slug: "renewal-pending", subscriptions: [{ status: "active" }, { status: "pending" }] },
    { slug: "missing-subscription", subscriptions: [] },
    { slug: "no-store", hasStore: false }
  ];
  const owners = [];
  for (const fixture of fixtures) {
    const { insertedId: userId } = await User.collection.insertOne({
      verificationStatus: "verified",
      verificationExpiryDate: future,
      ...fixture.owner
    });
    owners.push(userId);
    if (fixture.hasStore === false) continue;

    const { insertedId: storeId } = await StoreProfile.collection.insertOne({
      userId,
      storeType: fixture.storeType || "store",
      storeName: fixture.slug,
      slug: fixture.slug,
      status: fixture.status || "active",
      logo: fixture.logo,
      cover: fixture.cover,
      phone: "private-fixture"
    });
    const subscriptions = fixture.subscriptions || [{ status: "active" }];
    for (const [index, subscription] of subscriptions.entries()) {
      await StoreSubscription.collection.insertOne({
        storeId,
        endDate: future,
        createdAt: new Date(index),
        ...subscription
      });
    }
  }

  const readStores = async (cursor) => {
    const pageUrl = new URL(url);
    if (cursor) pageUrl.searchParams.set("cursor", cursor);
    const response = await fetch(pageUrl, { signal: AbortSignal.timeout(8000) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  };
  const { items: stores, nextCursor } = await readStores();
  assert.equal(nextCursor, null);
  assert.deepEqual(stores.map(({ slug, image }) => [slug, image]).sort(), [
    ["family", "cover.webp"], ["shop", "logo.webp"]
  ]);
  for (const store of stores) {
    assert.deepEqual(Object.keys(store).sort(), ["_id", "image", "slug", "storeName"]);
  }

  await User.collection.updateMany({ _id: { $in: owners.slice(0, 2) } }, {
    $set: { verificationStatus: "unverified" }
  });
  assert.deepEqual(await readStores(), { items: [], nextCursor: null });

  const extraOwners = Array.from({ length: 26 }, () => ({
    _id: new mongoose.Types.ObjectId(),
    verificationStatus: "verified",
    verificationExpiryDate: future
  }));
  const extraStores = extraOwners.map(({ _id }, i) => ({
    _id: new mongoose.Types.ObjectId(),
    userId: _id,
    storeName: `Store ${i}`,
    slug: `store-${i}`,
    status: "active"
  }));
  await User.collection.insertMany(extraOwners);
  await StoreProfile.collection.insertMany(extraStores);
  await StoreSubscription.collection.insertMany(extraStores.map(({ _id }) => ({
    storeId: _id, status: "active", endDate: future
  })));
  const first = await readStores();
  assert.equal(first.items.length, 12);
  assert.equal(first.nextCursor, first.items.at(-1)._id);

  const revoked = extraStores[10];
  await User.collection.updateOne({ _id: revoked.userId }, { $set: { verificationStatus: "unverified" } });
  const second = await readStores(first.nextCursor);
  const third = await readStores(second.nextCursor);
  assert.equal(second.items.length, 12);
  assert.equal(third.items.length, 1);
  assert.equal(third.nextCursor, null);
  assert.deepEqual(
    [first, second, third].flatMap(({ items }) => items.map(({ _id }) => _id)),
    extraStores.filter((store) => store !== revoked).reverse().map(({ _id }) => String(_id))
  );

  const invalid = await fetch(url + "?cursor=invalid", { signal: AbortSignal.timeout(8000) });
  assert.equal(invalid.status, 400);
});
