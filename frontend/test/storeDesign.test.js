import test from "node:test";
import assert from "node:assert/strict";
import {
  adaptLegacyStoreDesign, getDefaultStoreTemplateId, getStoreDesignColors, safeStoreWebLink, getStoreDesignPresentation,
  normalizeStoreDesign, resolveStorefrontDesign, STORE_DESIGN_VERSION
} from "../src/utils/storeDesign.js";

const productId = "100000000000000000000001";

test("compatibility conversion keeps legacy content, order, colors and visibility, with a reachable catalog", () => {
  const existing = {
    activity: { templateKey: "family-food" },
    advancedCustomizationEnabled: true,
    advancedCustomization: {
      primaryColor: "#abc",
      sectionOrder: ["story", "hero", "intro", "products", "featuredProducts"],
      hiddenSections: ["intro", "products"],
      hero: { title: "مرحبًا", image: "uploads/old.webp", buttonLabel: "قصتنا", buttonTarget: "story" },
      story: { text: "قصة\nالمشروع", images: ["uploads/story.webp", "https://example.invalid/legacy.webp"] },
      featuredProductIds: [productId]
    }
  };
  const design = adaptLegacyStoreDesign(existing);
  assert.equal(design.schemaVersion, STORE_DESIGN_VERSION);
  assert.equal(getStoreDesignPresentation(design.templateId).presentation, "family-food");
  assert.equal(design.theme.primaryColor, "#aabbcc");
  assert.deepEqual(design.sections.map(({ id, enabled }) => [id, enabled]), [
    ["story", true], ["hero", true], ["intro", false], ["products", true], ["featured-products", true]
  ]);
  assert.deepEqual(design.sections[0].props, {
    title: "", text: "قصة\nالمشروع", images: ["uploads/story.webp", "https://example.invalid/legacy.webp"]
  });
  assert.equal(design.sections[1].props.image, "uploads/old.webp");
  assert.equal(design.sections[1].props.buttonTarget, "story");
  assert.deepEqual(design.sections[4].props.productIds, [productId]);
  assert.deepEqual(existing.advancedCustomization.hiddenSections, ["intro", "products"]);
});

test("a published visual template is independent of activity, but respects the current customization entitlement", () => {
  const store = {
    activity: { templateKey: "family-handicrafts" },
    customizationEnabled: true,
    advancedCustomizationEnabled: true,
    publishedDesign: {
      schemaVersion: STORE_DESIGN_VERSION,
      templateId: "editorial",
      theme: { primaryColor: "#fff" },
      sections: [{ id: "note", type: "text", props: { text: "محتوى منشور" } }]
    }
  };
  const design = resolveStorefrontDesign(store);
  assert.equal(getStoreDesignPresentation(design.templateId).layout, "editorial");
  assert.deepEqual(getStoreDesignColors(design, store), { storefrontColor: "#ffffff", storefrontTextColor: "#111827" });
  assert.equal(design.sections[0].props.text, "محتوى منشور");
  assert.equal(design.sections[1].type, "catalog");
  for (const feature of ["customizationEnabled", "advancedCustomizationEnabled"]) {
    assert.equal(resolveStorefrontDesign({ ...store, _id: "store-1", [feature]: false }).templateId,
      getDefaultStoreTemplateId("store-1"));
  }
  assert.equal(resolveStorefrontDesign({ ...store, _id: "store-1", publishedDesign: { schemaVersion: 2 } }).templateId,
    getDefaultStoreTemplateId("store-1"));
});

test("default storefront design is deterministic, uses all four templates, and never overrides a published design", () => {
  const ids = Array.from({ length: 128 }, (_, index) => index.toString(16).padStart(24, "0"));
  const templates = ids.map(getDefaultStoreTemplateId);
  assert.deepEqual(new Set(templates), new Set(["market", "editorial", "pulse", "hearth"]));
  assert.deepEqual(ids.map(getDefaultStoreTemplateId), templates);

  const defaultDesign = {
    schemaVersion: STORE_DESIGN_VERSION,
    templateId: "hearth",
    theme: { primaryColor: "#984d36" },
    sections: [{ id: "products", type: "catalog", props: {} }]
  };
  const store = { _id: "store-default", defaultDesign };
  assert.equal(resolveStorefrontDesign(store).templateId, "hearth");
  assert.equal(resolveStorefrontDesign({ ...store, customizationEnabled: false }).templateId, "hearth");
  assert.equal(resolveStorefrontDesign({
    ...store,
    customizationEnabled: true,
    advancedCustomizationEnabled: true,
    publishedDesign: {
      ...defaultDesign,
      templateId: "editorial"
    }
  }).templateId, "editorial");
});

test("section normalization supports repeated types and bounds slides, targets, and media references", () => {
  const design = normalizeStoreDesign({
    schemaVersion: STORE_DESIGN_VERSION,
    sections: [
      { id: "intro-banner", type: "banner", props: { title: "أولًا", image: "javascript:bad", buttonTarget: "https://example.invalid" } },
      { id: "second-banner", type: "banner", props: { image: "uploads/second.webp" } },
      { id: "second-banner", type: "text", props: { text: "Duplicate" } },
      { id: "unsafe-image", type: "image", enabled: false, props: { image: "uploads/../other.webp" } },
      { id: "carousel", type: "slideshow", props: {
        autoplay: true,
        intervalMs: 1000,
        slides: Array.from({ length: 8 }, (_, index) => ({ title: String(index), image: "https://example.invalid/image.webp" }))
      } },
      { id: "products", type: "catalog", enabled: false },
      { id: "other-catalog", type: "catalog" },
      { id: "unsupported", type: "unknown" }
    ]
  });
  assert.deepEqual(design.sections.map(section => section.id), ["intro-banner", "second-banner", "unsafe-image", "carousel", "products"]);
  assert.equal(design.sections[0].props.image, "");
  assert.equal(design.sections[0].props.buttonTarget, "products");
  assert.equal(design.sections[1].props.image, "uploads/second.webp");
  assert.equal(design.sections[2].enabled, false);
  assert.equal(design.sections[2].props.image, "");
  assert.equal(design.sections[3].props.slides.length, 6);
  assert.equal(design.sections[3].props.intervalMs, 5000);
  assert.equal(design.sections[3].props.autoplay, true);
  assert.equal(design.sections[3].props.slides[0].image, "");
  assert.equal(design.sections.at(-1).enabled, true);
});

test("store links accept web destinations without user credentials", () => {
  assert.equal(safeStoreWebLink("https://example.invalid/store"), "https://example.invalid/store");
  assert.equal(safeStoreWebLink("ftp://example.invalid/store"), null);
  assert.equal(safeStoreWebLink("https://user@example.invalid/store"), null);
  assert.equal(safeStoreWebLink("/store"), null);
});

test("medium-bright store accent uses the text color with stronger contrast", () => {
  const design = { templateId: "market", theme: { primaryColor: "#0b89ed" } };
  assert.equal(getStoreDesignColors(design).storefrontTextColor, "#111827");
  assert.equal(getStoreDesignColors({ ...design, theme: { primaryColor: "#176b61" } }).storefrontTextColor, "#ffffff");
});
