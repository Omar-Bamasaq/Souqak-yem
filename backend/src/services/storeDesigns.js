import mongoose from "mongoose";
import Ad from "../models/Ad.js";
import StoreProfile from "../models/StoreProfile.js";
import StoreSubscription from "../models/StoreSubscription.js";
import StoreDesign from "../models/StoreDesign.js";
import StoreDesignRelease from "../models/StoreDesignRelease.js";
import StoreDesignMedia from "../models/StoreDesignMedia.js";
import { getSafeAdvancedCustomization, STORE_ADVANCED_PALETTES } from "../utils/storeAdvancedCustomization.js";
import { hasStoreFeature } from "../utils/storeFeatureUtils.js";
import { getStoreProductPricing } from "../utils/storeProductPricing.js";
import {
  STORE_DESIGN_VERSION, STORE_DESIGN_COLORS, STORE_DESIGN_HISTORY_LIMIT, STORE_OBJECT_ID,
  storeDesignContract, mapStoreDesignMedia, storeDesignReferences
} from "../utils/storeDesignContract.js";

export class StoreDesignError extends Error {
  constructor(status, code, details) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const DEFAULT_STORE_TEMPLATES = ["market", "editorial", "pulse", "hearth"];

export function getDefaultStoreTemplateId(storeId) {
  const value = String(storeId || "").toLowerCase();
  if (!value) return DEFAULT_STORE_TEMPLATES[0];
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return DEFAULT_STORE_TEMPLATES[(hash >>> 0) % DEFAULT_STORE_TEMPLATES.length];
}

export function hasStoreDesignAccess(store, subscription) {
  const context = { status: store.status, subscription };
  return store.status === "active"
    && hasStoreFeature(context, "customization")
    && hasStoreFeature(context, "advancedCustomization");
}

export async function getDesignStore(storeId, { userId, session = null, designProfile = false } = {}) {
  if (!STORE_OBJECT_ID.test(String(storeId || ""))) throw new StoreDesignError(404, "STORE_NOT_FOUND");
  const store = await StoreProfile.findOne({
    _id: storeId, ...(userId ? { userId } : { status: "active" })
  }).select(designProfile ? "_id status storeType activityKey businessActivity primaryColor advancedCustomization selectedCategories" : "_id status")
    .session(session).lean();
  if (!store) throw new StoreDesignError(404, "STORE_NOT_FOUND");
  const subscription = await StoreSubscription.findOne({ storeId: store._id })
    .sort({ createdAt: -1 }).populate("planId", "type features").session(session).lean();
  if (!hasStoreDesignAccess(store, subscription)) {
    throw new StoreDesignError(userId ? 403 : 404, userId ? "STORE_DESIGN_DISABLED" : "STORE_NOT_FOUND");
  }
  return { ...store, subscription };
}

function loadDraft(storeId, session = null) {
  return StoreDesign.findById(storeId).select("+draft +legacyMedia +legacyTemplateId").session(session).lean();
}

function legacyObject(value) {
  return value instanceof Map ? Object.fromEntries(value) : value || {};
}

async function makeSeed(store, session = null) {
  const advanced = getSafeAdvancedCustomization(store.advancedCustomization);
  const templateId = getDefaultStoreTemplateId(store._id);
  const preservesLegacyTheme = store.advancedCustomization
    && (advanced.theme !== "classic"
      || STORE_DESIGN_COLORS.some(key => advanced[key] !== STORE_ADVANCED_PALETTES.classic[key]));
  const rawPrimaryColor = typeof store.primaryColor === "string" ? store.primaryColor.trim() : "";
  const primaryColor = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(rawPrimaryColor)
    ? rawPrimaryColor.length === 4
      ? `#${[...rawPrimaryColor.slice(1)].map(digit => digit + digit).join("")}`
      : rawPrimaryColor
    : null;
  const legacyMedia = {};
  if (advanced.hero.image) legacyMedia["legacy:hero"] = advanced.hero.image;
  advanced.story.images.forEach((image, index) => { legacyMedia[`legacy:story-${index + 1}`] = image; });

  let oldProducts = [];
  if (advanced.featuredProductIds.length) {
    let query = Ad.find({
      _id: { $in: advanced.featuredProductIds }, storeProfileId: store._id, isDeleted: { $ne: true }
    }).select("_id");
    if (session) query = query.session(session);
    oldProducts = await query.lean();
  }
  const owned = new Set(oldProducts.map(item => String(item._id)));
  const { image, ...banner } = advanced.hero;
  const sections = {
    intro: { id: "intro", type: "intro", props: {} },
    hero: { id: "hero", type: "banner", props: { ...banner, ...(image ? { image: "legacy:hero" } : {}) } },
    story: { id: "story", type: "story", props: { text: advanced.story.text, images: Object.keys(legacyMedia).filter(key => key.startsWith("legacy:story-")) } },
    featuredProducts: { id: "featured-products", type: "productCollection", props: { productIds: advanced.featuredProductIds.map(id => id.toLowerCase()).filter(id => owned.has(id)) } },
    products: { id: "products", type: "catalog", props: {} }
  };
  const order = store.advancedCustomization ? advanced.sectionOrder : ["intro", "products"];
  const draft = storeDesignContract.parse({
    schemaVersion: STORE_DESIGN_VERSION, templateId,
    theme: preservesLegacyTheme
      ? Object.fromEntries(STORE_DESIGN_COLORS.map(key => [key, advanced[key]]))
      : primaryColor && primaryColor.toLowerCase() !== STORE_ADVANCED_PALETTES.classic.primaryColor
        ? { primaryColor } : null,
    sections: order.map(key => ({ ...sections[key], enabled: key === "products" || !advanced.hiddenSections.includes(key) }))
  });
  return { draft, draftRevision: 0, legacyMedia, visibleReleases: [] };
}

function assertRevision(state, expectedRevision) {
  if (state.draftRevision !== expectedRevision) {
    throw new StoreDesignError(409, "STORE_DESIGN_REVISION_CONFLICT", { draftRevision: state.draftRevision });
  }
}

async function validateReferences(store, state, design, session) {
  if (design.templateId.startsWith("legacy:") && design.templateId !== state.legacyTemplateId) {
    throw new StoreDesignError(400, "STORE_DESIGN_TEMPLATE_INVALID");
  }
  const { mediaIds, productIds } = storeDesignReferences(design);
  const legacyMedia = legacyObject(state.legacyMedia);
  const uploadedIds = mediaIds.filter(id => !id.startsWith("legacy:"));
  for (const id of mediaIds) {
    if (id.startsWith("legacy:") && !Object.hasOwn(legacyMedia, id)) throw new StoreDesignError(400, "STORE_DESIGN_MEDIA_INVALID");
  }
  if (uploadedIds.length && await StoreDesignMedia.countDocuments({
    _id: { $in: uploadedIds }, storeId: store._id
  }).session(session) !== uploadedIds.length) throw new StoreDesignError(400, "STORE_DESIGN_MEDIA_INVALID");
  if (productIds.length && await Ad.countDocuments({
    _id: { $in: productIds }, storeProfileId: store._id, isDeleted: { $ne: true }
  }).session(session) !== productIds.length) throw new StoreDesignError(400, "STORE_DESIGN_PRODUCTS_INVALID");
  const categoryIds = new Set((store.selectedCategories || []).map(String));
  if (design.sections.some(section => section.type === "categories" && section.props.items?.some(item => !categoryIds.has(item.categoryId)))) {
    throw new StoreDesignError(400, "STORE_DESIGN_CATEGORIES_INVALID");
  }
}

async function restoreDesignReferences(store, design, session) {
  const { productIds } = storeDesignReferences(design);
  const products = productIds.length ? await Ad.find({
    _id: { $in: productIds }, storeProfileId: store._id, isDeleted: { $ne: true }
  }).select("_id").session(session).lean() : [];
  const allowedProducts = new Set(products.map(product => String(product._id)));
  const allowedCategories = new Set((store.selectedCategories || []).map(String));
  return { ...design, sections: design.sections.map(section => {
    if (section.type === "productCollection") {
      return { ...section, props: { ...section.props, productIds: section.props.productIds.filter(id => allowedProducts.has(id)) } };
    }
    if (section.type === "categories" && section.props.items) {
      return { ...section, props: { ...section.props, items: section.props.items.filter(item => allowedCategories.has(item.categoryId)) } };
    }
    return section;
  }) };
}

function publicReleaseId(key) {
  return key.slice(25);
}

function releaseMetadata(release) {
  return { releaseId: publicReleaseId(release._id), createdAt: release.createdAt, restoredFrom: release.restoredFrom };
}

function projectDesign(storeId, design, legacyMedia, { preview = false } = {}) {
  const assets = legacyObject(legacyMedia);
  const folder = preview ? "store-design-preview" : "store-design-media";
  // Public projections omit hidden elements entirely, including their copy and asset references.
  const view = preview ? design : { ...design, sections: design.sections.filter(section => section.enabled) };
  return mapStoreDesignMedia(view, id => id.startsWith("legacy:") ? assets[id] || "" : `${folder}/${storeId}/${id}/med`);
}

export async function readStoreDesign(storeId, userId) {
  const store = await getDesignStore(storeId, { userId, designProfile: true });
  const state = await loadDraft(store._id) || await makeSeed(store);
  const keys = state.visibleReleases;
  const entries = keys.length ? await StoreDesignRelease.find({ _id: { $in: keys }, storeId: store._id })
    .select("_id createdAt restoredFrom").lean() : [];
  const releases = new Map(entries.map(item => [item._id, releaseMetadata(item)]));
  return {
    draft: state.draft, draftRevision: state.draftRevision,
    publishedReleaseId: keys[0] ? publicReleaseId(keys[0]) : null,
    releases: keys.map(key => releases.get(key)).filter(Boolean)
  };
}

export async function previewStoreDesign(storeId, userId, design) {
  const store = await getDesignStore(storeId, { userId, designProfile: true });
  const state = await loadDraft(store._id) || await makeSeed(store);
  const candidate = design || state.draft;
  if (design) await validateReferences(store, state, candidate, null);
  const productIds = storeDesignReferences(candidate, { visibleOnly: true }).productIds;
  const context = { status: store.status, subscription: store.subscription };
  const data = await loadStoreDesignCollections(store._id, candidate, productIds, {
    discountsEnabled: hasStoreFeature(context, "discounts"),
    inventoryEnabled: hasStoreFeature(context, "inventory"),
    deliveryEnabled: hasStoreFeature(context, "delivery")
  });
  return {
    design: projectDesign(store._id, candidate, state.legacyMedia, { preview: true }),
    ...data,
    draftRevision: state.draftRevision
  };
}

export async function saveStoreDesign(storeId, userId, { expectedRevision, design }) {
  try {
    return await mongoose.connection.transaction(async session => {
      const store = await getDesignStore(storeId, { userId, session, designProfile: true });
      const existing = await loadDraft(store._id, session);
      const state = existing || await makeSeed(store, session);
      assertRevision(state, expectedRevision);
      await validateReferences(store, state, design, session);
      const draftRevision = expectedRevision + 1;
      if (existing) {
        const result = await StoreDesign.updateOne(
          { _id: store._id, draftRevision: expectedRevision }, { $set: { draft: design, draftRevision } },
          { session, runValidators: true }
        );
        if (!result.matchedCount) throw new StoreDesignError(409, "STORE_DESIGN_REVISION_CONFLICT");
      } else {
        await StoreDesign.create([{
          _id: store._id, draft: design, draftRevision, legacyMedia: state.legacyMedia, legacyTemplateId: state.legacyTemplateId
        }], { session });
      }
      return { draft: design, draftRevision };
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const state = await loadDraft(storeId);
    throw new StoreDesignError(409, "STORE_DESIGN_REVISION_CONFLICT", { draftRevision: state?.draftRevision });
  }
}

export async function publishStoreDesign(storeId, userId, { expectedRevision, key, restoreId = null }) {
  return mongoose.connection.transaction(async session => {
    const store = await getDesignStore(storeId, { userId, session, designProfile: true });
    const releaseKey = `${store._id}:${key}`;
    const requestFingerprint = JSON.stringify([expectedRevision, restoreId]);
    const replay = await StoreDesignRelease.findById(releaseKey).session(session).lean();
    if (replay) {
      if (replay.requestFingerprint !== requestFingerprint) throw new StoreDesignError(409, "STORE_DESIGN_KEY_REUSED");
      return { ...releaseMetadata(replay), draftRevision: replay.draftRevision, replayed: true };
    }
    const state = await loadDraft(store._id, session);
    if (!state) throw new StoreDesignError(409, "STORE_DESIGN_DRAFT_REQUIRED");
    assertRevision(state, expectedRevision);

    let design = state.draft;
    let legacyMedia = legacyObject(state.legacyMedia);
    if (restoreId) {
      const targetKey = `${store._id}:${restoreId}`;
      if (!state.visibleReleases.slice(1).includes(targetKey)) throw new StoreDesignError(404, "STORE_DESIGN_RELEASE_NOT_FOUND");
      const previous = await StoreDesignRelease.findById(targetKey).session(session).lean();
      if (!previous) throw new StoreDesignError(404, "STORE_DESIGN_RELEASE_NOT_FOUND");
      design = await restoreDesignReferences(store, previous.design, session);
      legacyMedia = legacyObject(previous.legacyMedia);
    }
    await validateReferences(store, { ...state, legacyMedia }, design, session);
    const visibleRefs = storeDesignReferences(design, { visibleOnly: true });
    const draftRevision = expectedRevision + 1;
    const result = await StoreDesign.updateOne(
      { _id: store._id, draftRevision: expectedRevision },
      { $set: { draftRevision, visibleReleases: [releaseKey, ...state.visibleReleases].slice(0, STORE_DESIGN_HISTORY_LIMIT + 1) } },
      { session, runValidators: true }
    );
    if (!result.matchedCount) throw new StoreDesignError(409, "STORE_DESIGN_REVISION_CONFLICT");
    const [release] = await StoreDesignRelease.create([{
      _id: releaseKey, storeId: store._id, design, legacyMedia, ...visibleRefs,
      requestFingerprint, publishedBy: userId, restoredFrom: restoreId, draftRevision
    }], { session });
    return { ...releaseMetadata(release), draftRevision, replayed: false };
  });
}

export async function readPublishedStoreDesign(storeId) {
  const state = await StoreDesign.findById(storeId).select("visibleReleases").lean();
  const key = state?.visibleReleases?.[0];
  if (!key) return null;
  const release = await StoreDesignRelease.findOne({ _id: key, storeId }).lean();
  if (!release) return null;
  return { design: projectDesign(storeId, release.design, release.legacyMedia), productIds: release.productIds };
}

export async function readStorefrontDesign(store, {
  customizationEnabled = false, advancedCustomizationEnabled = false
} = {}) {
  const published = advancedCustomizationEnabled ? await readPublishedStoreDesign(store._id) : null;
  const seed = await makeSeed({
    ...store,
    primaryColor: customizationEnabled ? store.primaryColor : null,
    advancedCustomization: advancedCustomizationEnabled ? store.advancedCustomization : null
  });
  const defaultDesign = projectDesign(store._id, seed.draft, seed.legacyMedia);
  return {
    defaultDesign,
    publishedDesign: published?.design || null,
    design: published?.design || defaultDesign,
    productIds: published?.productIds || storeDesignReferences(seed.draft, { visibleOnly: true }).productIds
  };
}

export async function isPublishedStoreMedia(storeId, assetId) {
  const state = await StoreDesign.findById(storeId).select("visibleReleases").lean();
  const key = state?.visibleReleases?.[0];
  return Boolean(key && await StoreDesignRelease.exists({ _id: key, storeId, mediaIds: assetId }));
}

export async function loadStoreDesignProducts(storeId, productIds, capabilities) {
  if (!productIds.length) return [];
  const products = await Ad.find({
    _id: { $in: productIds }, storeProfileId: storeId, status: "approved",
    expiresAt: { $gt: new Date() }, isVisible: { $ne: false },
    isArchived: { $ne: true }, sold: { $ne: true }, isDeleted: { $ne: true }
  })
    .select("_id title description price currency priceOnContact images condition isAvailable isAvailableForDelivery inventoryEnabled stockQuantity discountEnabled discountType discountValue adType categoryId storeProfileId featured createdAt publishedAt expiresAt")
    .populate("categoryId", "name slug")
    .populate("storeProfileId", "storeName slug logo businessActivity storeType")
    .lean();
  const byId = new Map(products.map(product => [String(product._id), product]));
  return productIds.map(id => byId.get(String(id))).filter(Boolean).map(product => {
    const pricing = getStoreProductPricing(product);
    const discountEnabled = capabilities.discountsEnabled && pricing.discountEnabled;
    const inventoryEnabled = capabilities.inventoryEnabled && product.inventoryEnabled === true;
    return {
      ...product, discountEnabled, inventoryEnabled,
      isAvailableForDelivery: capabilities.deliveryEnabled && product.isAvailableForDelivery === true,
      stockQuantity: inventoryEnabled ? product.stockQuantity : undefined,
      discountType: discountEnabled ? pricing.discountType : null,
      discountValue: discountEnabled ? pricing.discountValue : 0,
      originalPrice: pricing.originalPrice,
      unitPrice: discountEnabled ? pricing.unitPrice : pricing.originalPrice
    };
  });
}

export async function loadStoreDesignCollections(storeId, design, productIds, capabilities) {
  const groups = design.sections.filter(section => section.enabled && section.type === "productCollection");
  const sources = new Set(groups.map(group => group.props.source).filter(source => source && source !== "manual"));
  const entries = await Promise.all([...sources].map(async source => {
    if (source === "discounts" && !capabilities.discountsEnabled) return [source, []];
    const query = { storeProfileId: storeId, status: "approved", expiresAt: { $gt: new Date() },
      isVisible: { $ne: false }, isArchived: { $ne: true }, sold: { $ne: true }, isDeleted: { $ne: true } };
    if (source === "featured") query.featured = true;
    if (source === "discounts") Object.assign(query, { adType: "sell", price: { $gt: 0 }, discountEnabled: true });
    const rows = await Ad.find(query).select("_id price discountEnabled discountType discountValue adType")
      .sort({ publishedAt: -1, createdAt: -1, _id: -1 }).limit(source === "discounts" ? 24 : 8).lean();
    return [source, rows.filter(row => source !== "discounts" || getStoreProductPricing(row).discountEnabled)
      .slice(0, 8).map(row => String(row._id))];
  }));
  const bySource = new Map(entries);
  const collections = Object.fromEntries(groups.map(group => [
    group.id, bySource.get(group.props.source) || group.props.productIds
  ]));
  const ids = [...new Set([...productIds, ...Object.values(collections).flat()])];
  return { products: await loadStoreDesignProducts(storeId, ids, capabilities), collections };
}
