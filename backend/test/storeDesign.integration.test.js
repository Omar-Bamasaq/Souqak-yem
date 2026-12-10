import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import sharp from "sharp";
import { startReplica } from "../testSupport/studioReplica.js";

const executable = process.env.SOUQAK_DESIGN_LOCAL_MONGOD;
test("real local Mongo replica enforces the design lifecycle and protected media", {
  skip: !executable && "Set SOUQAK_DESIGN_LOCAL_MONGOD to the local mongod executable",
  timeout: 90000
}, async t => {
  // This suite starts its own server and never reads the application's MongoDB URI.
  process.env.JWT_ACCESS_SECRET = "design-integration-fixture-access-key";
  process.env.JWT_REFRESH_SECRET = "design-integration-fixture-refresh-key";
  const directory = await startReplica(t, executable);
  const [
    { createStoreDesignRouters }, { default: publicStores }, { createStorePwaAppRouter },
    { default: StoreProfile }, { default: StoreSubscription }, { default: Plan },
    { default: Ad }, { default: User }, { default: StoreDesign }, { default: StoreDesignRelease },
    { signAccessToken }, { csrfProtection }, { getDefaultStoreTemplateId }
  ] = await Promise.all([
    import("../src/routes/storeDesigns.js"), import("../src/routes/stores.js"), import("../src/routes/storePwaApp.js"),
    import("../src/models/StoreProfile.js"), import("../src/models/StoreSubscription.js"), import("../src/models/Plan.js"),
    import("../src/models/Ad.js"), import("../src/models/User.js"), import("../src/models/StoreDesign.js"),
    import("../src/models/StoreDesignRelease.js"), import("../src/config/jwt.js"), import("../src/middleware/security.js"),
    import("../src/services/storeDesigns.js")
  ]);
  const id = () => new mongoose.Types.ObjectId();
  const [owner, outsider, shop, family, shopPlan, familyPlan, product, foreignProduct, category,
    restrictedOwner, restrictedStore, restrictedPlan] = Array.from({ length: 12 }, id);
  const now = new Date();
  const expiry = new Date(now.getTime() + 3600000);
  const features = { customization: true, advancedCustomization: true, pwa: true, discounts: true };
  await User.collection.insertMany([
    { _id: owner, role: "seller" }, { _id: outsider, role: "buyer" }, { _id: restrictedOwner, role: "seller" }
  ]);
  await StoreProfile.collection.insertMany([
    {
      _id: shop, userId: owner, storeType: "store", status: "active", slug: "design-shop", storeName: "Local Shop", businessActivity: "Retail",
      selectedCategories: [category], primaryColor: "#123456",
      advancedCustomization: { hero: { title: "Legacy headline", image: "uploads/legacy-hero.webp" } }
    },
    { _id: family, userId: owner, storeType: "family-production", status: "active", slug: "design-family", storeName: "Local Family", businessActivity: "Food" },
    { _id: restrictedStore, userId: restrictedOwner, storeType: "store", status: "active", slug: "design-basic", storeName: "Basic Store", businessActivity: "Retail" }
  ]);
  await Plan.collection.insertMany([
    { _id: shopPlan, type: "store", features },
    { _id: familyPlan, type: "family-production", features },
    { _id: restrictedPlan, type: "store", features: {} }
  ]);
  await StoreSubscription.collection.insertMany([
    { storeId: shop, userId: owner, planId: shopPlan, status: "active", startDate: now, endDate: expiry, createdAt: now },
    { storeId: family, userId: owner, planId: familyPlan, status: "active", startDate: now, endDate: expiry, createdAt: now },
    { storeId: restrictedStore, userId: restrictedOwner, planId: restrictedPlan, status: "active", startDate: now, endDate: expiry, createdAt: now }
  ]);
  await Ad.collection.insertMany([
    { _id: product, storeProfileId: shop, title: "Shop item", price: 500, currency: "YER", status: "approved", expiresAt: expiry, discountEnabled: true, discountType: "percentage", discountValue: 20, adType: "sell" },
    { _id: foreignProduct, storeProfileId: family, title: "Family item", price: 600, currency: "YER", status: "approved", expiresAt: expiry }
  ]);
  const token = signAccessToken({ userId: String(owner) });
  const outsiderToken = signAccessToken({ userId: String(outsider) });
  const restrictedToken = signAccessToken({ userId: String(restrictedOwner) });
  const { owner: ownerRoutes, files } = createStoreDesignRouters({ mediaDirectory: path.join(directory, "media") });
  const app = express();
  app.use(cookieParser(), express.json());
  app.use("/api", csrfProtection);
  app.use("/api/store-designs", ownerRoutes);
  app.use("/api/stores", publicStores);
  app.use("/uploads", files);
  app.use("/store", createStorePwaAppRouter({ origin: "http://127.0.0.1", assetOrigin: "http://127.0.0.1" }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const storePath = `/api/store-designs/${shop}`;
  const familyPath = `/api/store-designs/${family}`;
  const publicPath = "/api/stores/design-shop";
  const request = async (url, { method = "GET", as = token, body, key, csrf = true, storePwaId } = {}) => {
    const headers = {};
    if (as) headers.Authorization = `Bearer ${as}`;
    if (csrf) { headers.Cookie = "csrfToken=fixture"; headers["X-CSRF-Token"] = "fixture"; }
    if (key) headers["Idempotency-Key"] = key;
    if (storePwaId) headers["X-Souqak-Store-PWA-Id"] = String(storePwaId);
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const response = await fetch(origin + url, { method, headers, body, signal: AbortSignal.timeout(8000) });
    const type = response.headers.get("content-type") || "";
    return { status: response.status, headers: response.headers,
      body: type.includes("json") ? await response.json() : type.startsWith("image/") ? Buffer.from(await response.arrayBuffer()) : await response.text() };
  };
  const save = (expectedRevision, design, prefix = storePath) => request(prefix + "/draft", {
    method: "PUT", body: { expectedRevision, design }
  });
  const publish = (expectedRevision, key, restoreId) => request(storePath + (restoreId ? `/releases/${restoreId}/restore` : "/publish"), {
    method: "POST", key, body: { expectedRevision }
  });
  const catalog = { id: "products", type: "catalog", enabled: true, props: {} };
  const uploadForm = (data, mime, filename) => {
    const form = new FormData();
    form.append("image", new Blob([data], { type: mime }), filename);
    return form;
  };

  assert.equal((await request(storePath + "/draft", { as: null })).status, 401);
  assert.equal((await request(storePath + "/draft", { as: outsiderToken })).status, 404);
  assert.equal((await request(storePath + "/publish", { method: "POST", body: {}, csrf: false })).body.code, "CSRF_TOKEN_INVALID");
  const seed = await request(storePath + "/draft");
  assert.equal(seed.status, 200);
  assert.equal(seed.body.draftRevision, 0);
  assert.equal(seed.body.draft.templateId, getDefaultStoreTemplateId(String(shop)));
  assert.equal(seed.body.draft.theme.primaryColor, "#123456");
  assert.equal(seed.body.draft.sections.find(section => section.id === "hero").props.image, "legacy:hero");
  assert.equal(await StoreDesign.countDocuments(), 0);
  const publicShop = await request(publicPath, { as: null });
  assert.equal(publicShop.body.store.advancedCustomization.hero.image, "uploads/legacy-hero.webp");
  assert.equal(publicShop.body.store.defaultDesign.templateId, seed.body.draft.templateId);
  assert.equal(publicShop.body.store.defaultDesign.theme.primaryColor, "#123456");
  assert.equal(publicShop.body.store.defaultDesign.sections.find(section => section.id === "hero").props.title, "Legacy headline");
  assert.equal(publicShop.body.store.defaultDesign.sections.find(section => section.id === "hero").props.image, "uploads/legacy-hero.webp");
  assert.equal(publicShop.body.store.publishedDesign, undefined);
  const familySeed = await request(familyPath + "/draft");
  assert.equal(familySeed.body.draft.templateId, getDefaultStoreTemplateId(String(family)));
  const basicStorefront = await request("/api/stores/design-basic", { as: null });
  assert.equal(basicStorefront.body.store.defaultDesign.templateId, getDefaultStoreTemplateId(String(restrictedStore)));
  assert.equal((await request(`/api/store-designs/${restrictedStore}/draft`, { as: restrictedToken })).status, 403);
  assert.equal(await StoreDesign.countDocuments(), 0);
  assert.equal((await request(storePath + "/media", { method: "POST", body: uploadForm("<svg/>", "image/svg+xml", "invalid.svg") })).status, 400);

  const png = await sharp({ create: { width: 20, height: 15, channels: 3, background: "#345678" } }).png().toBuffer();
  const invalidPng = uploadForm("not a png", "image/png", "forged.png");
  assert.equal((await request(storePath + "/media", { method: "POST", body: invalidPng })).status, 400);
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAAMAAAALAAAAAABAAEAAAICRAEAIfkEAAwAAAAsAAAAAAEAAQAAAgJMAQA7", "base64");
  const animatedWebP = await sharp(gif, { animated: true }).webp({ delay: [120, 120] }).toBuffer();
  assert.equal((await sharp(animatedWebP).metadata()).pages, 2);
  assert.equal((await request(storePath + "/media", {
    method: "POST", body: uploadForm(animatedWebP, "image/webp", "animated.webp")
  })).status, 400);
  const poster = await sharp(animatedWebP, { page: 0, pages: 1 }).webp().toBuffer();
  assert.equal((await sharp(poster).metadata()).pages ?? 1, 1);
  const upload = async (form) => {
    const result = await request(storePath + "/media", { method: "POST", body: form });
    assert.equal(result.status, 201, JSON.stringify(result.body));
    return result.body.id;
  };
  const [photo, hiddenPhoto] = await Promise.all([
    upload(uploadForm(png, "image/png", "sample.png")),
    upload(uploadForm(poster, "image/webp", "poster.webp"))
  ]);
  const mediaUrl = (asset, scope = shop, variant = "med") => `/uploads/store-design-media/${scope}/${asset}/${variant}`;
  const previewUrl = (asset, scope = shop) => `/uploads/store-design-preview/${scope}/${asset}/med`;
  assert.equal((await request(storePath + "/media")).body.items.length, 2);
  assert.equal((await request(familyPath + "/media")).body.items.length, 0);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 404);
  assert.equal((await request(previewUrl(photo), { as: null })).status, 401);
  assert.equal((await request(previewUrl(photo), { as: outsiderToken })).status, 404);
  assert.equal((await request(previewUrl(photo, family))).status, 404);
  const privatePhoto = await request(previewUrl(photo));
  assert.equal(privatePhoto.status, 200);
  assert.match(privatePhoto.headers.get("cache-control"), /private.*no-store/);

  const original = { schemaVersion: 1, templateId: "editorial", sections: [
    { id: "banner", type: "banner", props: { title: "Draft headline", image: photo } },
    { id: "legacy-banner", type: "banner", props: { title: "Reused legacy media", image: "legacy:hero" } },
    { id: "hidden-banner", type: "banner", enabled: false, props: { title: "Private copy", image: hiddenPhoto } },
    { id: "selection", type: "productCollection", props: { productIds: [String(product)] } },
    { id: "category-images", type: "categories", props: { items: [{ categoryId: String(category), image: photo }] } }, catalog
  ] };
  assert.equal((await save(0, original, familyPath)).body.code, "STORE_DESIGN_MEDIA_INVALID");
  assert.equal((await save(0, { ...original, sections: [
    { id: "selection", type: "productCollection", props: { productIds: [String(foreignProduct)] } }, catalog
  ] })).body.code, "STORE_DESIGN_PRODUCTS_INVALID");
  assert.equal((await save(0, { ...original, sections: [
    { id: "categories", type: "categories", props: { items: [{ categoryId: String(id()), image: photo }] } }, catalog
  ] })).body.code, "STORE_DESIGN_CATEGORIES_INVALID");
  assert.equal((await save(0, { schemaVersion: 1, templateId: "market", sections: [catalog] }, familyPath)).status, 200);
  assert.equal((await save(0, { ...original, sections: [{ ...catalog, enabled: false }] })).status, 400);
  assert.equal((await save(0, { ...original, sections: [{ id: "script", type: "script", props: {} }, catalog] })).status, 400);
  assert.equal((await save(0, { ...original, sections: [
    { id: "banner", type: "banner", props: { image: "uploads/untrusted.webp" } }, catalog
  ] })).status, 400);
  const candidate = await request(storePath + "/preview", { method: "POST", body: { design: original } });
  assert.equal(candidate.status, 200, JSON.stringify(candidate.body));
  assert.equal(candidate.body.draftRevision, 0);
  assert.equal(await StoreDesign.countDocuments({ _id: shop }), 0);

  const edits = await Promise.all([save(0, original), save(0, original)]);
  assert.deepEqual(edits.map(item => item.status).sort(), [200, 409]);
  const afterDraft = await request(publicPath, { as: null });
  assert.equal(afterDraft.body.store.publishedDesign, undefined);
  assert.equal(afterDraft.body.store.advancedCustomization.hero.title, "Legacy headline");
  assert.match(afterDraft.headers.get("cache-control"), /no-store/);
  const preview = await request(storePath + "/preview");
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.design.sections[0].props.image, previewUrl(photo).replace("/uploads/", ""));
  assert.equal(preview.body.products[0].unitPrice, 400);

  const create = StoreDesignRelease.create;
  try {
    StoreDesignRelease.create = async () => { throw new Error("Synthetic release insertion failure"); };
    assert.equal((await publish(1, "rollback-first")).status, 500);
    assert.equal((await request(storePath + "/draft")).body.draftRevision, 1);
    assert.equal(await StoreDesignRelease.countDocuments(), 0);
  } finally {
    StoreDesignRelease.create = create;
  }
  const published = await Promise.all([publish(1, "first-release"), publish(1, "first-release")]);
  assert.deepEqual(published.map(item => item.status).sort(), [200, 201]);
  assert.equal(await StoreDesignRelease.countDocuments(), 1);
  assert.equal((await publish(2, "first-release")).body.code, "STORE_DESIGN_KEY_REUSED");
  const storefront = (await request(publicPath, { as: null })).body.store;
  assert.equal(storefront.publishedDesign.sections[0].props.title, "Draft headline");
  assert.equal(storefront.publishedDesign.sections.find(section => section.id === "legacy-banner").props.image, "uploads/legacy-hero.webp");
  assert.equal(storefront.publishedDesign.sections.find(section => section.id === "category-images").props.items[0].image, mediaUrl(photo).replace("/uploads/", ""));
  assert.equal(storefront.publishedDesign.sections.some(section => section.id === "hidden-banner"), false);
  assert.equal(storefront.designProducts[0].title, "Shop item");
  assert.equal((await request(publicPath + "/catalog", { as: null })).body.store, undefined);
  assert.equal((await request("/api/stores/design-family", { as: null })).body.store.publishedDesign, undefined);
  assert.equal((await request(mediaUrl(hiddenPhoto), { as: null })).status, 404);
  for (const variant of ["full", "med", "thumb"]) {
    const image = await request(mediaUrl(photo, shop, variant), { as: null });
    assert.equal(image.status, 200);
    assert.equal((await sharp(image.body).metadata()).format, "webp");
    assert.match(image.headers.get("cache-control"), /no-store/);
  }
  assert.equal((await request(mediaUrl(photo, family), { as: null })).status, 404);
  const manifest = await request(`/store/${shop}/manifest.webmanifest`, { as: null });
  assert.equal(manifest.status, 200);
  assert.ok(manifest.body.start_url.endsWith(`/store/${shop}/`));
  const shell = await request(`/store/${shop}/`, { as: null });
  assert.equal(shell.status, 200);
  assert.ok(shell.body.includes("design-shop"));

  const nextDraft = { schemaVersion: 1, templateId: "market", sections: [catalog] };
  assert.equal((await save(2, nextDraft)).body.draftRevision, 3);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 200);
  assert.equal((await publish(3, "second-release")).status, 201);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 404);
  assert.equal((await request(previewUrl(photo))).status, 200);
  const restored = await publish(4, "restore-first", "first-release");
  assert.equal(restored.status, 201);
  assert.equal(restored.body.restoredFrom, "first-release");
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 200);
  assert.equal((await publish(4, "restore-first", "first-release")).status, 200);
  assert.deepEqual((await request(storePath + "/draft")).body.draft.sections, [catalog]);
  for (let revision = 5; revision < 10; revision++) {
    assert.equal((await publish(revision, `additional-${revision}`)).status, 201);
  }
  assert.equal((await request(storePath + "/draft")).body.releases.length, 6);
  assert.equal(await StoreDesignRelease.countDocuments(), 8);
  assert.equal((await publish(10, "restore-evicted", "first-release")).status, 404);
  assert.equal((await publish(1, "first-release")).status, 200);
  assert.equal((await request(previewUrl(photo))).status, 200);
  assert.equal((await StoreProfile.findById(shop).lean()).advancedCustomization.hero.image, "uploads/legacy-hero.webp");
  assert.equal((await save(10, original)).status, 200);
  assert.equal((await publish(11, "current-photo")).status, 201);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 200);

  await Plan.collection.updateOne({ _id: shopPlan }, { $set: { "features.advancedCustomization": false } });
  assert.equal((await request(storePath + "/draft")).status, 403);
  assert.equal((await publish(12, "blocked-plan")).status, 403);
  assert.equal((await request(previewUrl(photo))).status, 403);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 404);
  const downgraded = (await request(publicPath, { as: null })).body.store;
  assert.equal(downgraded.publishedDesign, undefined);
  assert.equal(downgraded.advancedCustomization, undefined);
  assert.equal((await request(`/store/${shop}/manifest.webmanifest`, { as: null })).status, 200);
  await Plan.collection.updateOne({ _id: shopPlan }, { $set: { "features.pwa": false } });
  assert.equal((await request(publicPath, { as: null, storePwaId: shop })).status, 404);
  assert.equal((await request(publicPath + "/catalog", { as: null, storePwaId: shop })).status, 404);
  assert.equal((await request(publicPath, { as: null })).status, 200);
  await StoreSubscription.collection.updateOne({ storeId: shop }, { $set: { endDate: new Date(0) } });
  assert.equal((await request(publicPath, { as: null })).status, 404);
  assert.equal((await request(publicPath + "/catalog", { as: null })).status, 404);
  assert.equal((await request(`/store/${shop}/manifest.webmanifest`, { as: null })).status, 404);
  assert.equal((await request(mediaUrl(photo), { as: null })).status, 404);
});
