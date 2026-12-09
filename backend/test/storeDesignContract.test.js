import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStoreDesign, STORE_DESIGN_SECTIONS, STORE_DESIGN_TEMPLATES } from "../../frontend/src/utils/storeDesign.js";
import { STORE_DESIGN_VERSION, mapStoreDesignMedia, storeDesignContract, storeDesignReferences } from "../src/utils/storeDesignContract.js";

const mediaId = "100000000000000000000001";
const productId = "100000000000000000000002";
const catalog = { id: "products", type: "catalog", props: {} };

test("server and renderer agree on both templates and every section type", () => {
  const inputs = {
    intro: {}, banner: { image: mediaId, text: "Banner", buttonTarget: "products" },
    story: { images: [mediaId], text: "Story" }, catalog: {},
    productCollection: { productIds: [productId] },
    categories: { title: "Categories", items: [{ categoryId: productId, image: mediaId }] },
    text: { text: "Text" }, image: { image: mediaId },
    slideshow: { autoplay: true, intervalMs: 5000, slides: [{ image: mediaId }] }
  };
  assert.deepEqual(Object.keys(inputs), Object.keys(STORE_DESIGN_SECTIONS));
  for (const templateId of Object.keys(STORE_DESIGN_TEMPLATES)) {
    const input = {
      schemaVersion: STORE_DESIGN_VERSION, templateId, theme: { primaryColor: "#abc" },
      sections: Object.entries(inputs).map(([type, props]) => ({ id: type === "catalog" ? "products" : type.toLowerCase(), type, props }))
    };
    const validated = storeDesignContract.parse(input);
    const rendered = normalizeStoreDesign(validated);
    assert.equal(rendered.templateId, templateId);
    assert.deepEqual(rendered.sections.map(section => section.type), Object.keys(inputs));
    const references = storeDesignReferences(validated);
    assert.deepEqual(references, { mediaIds: [mediaId], productIds: [productId] });
    const resolved = mapStoreDesignMedia(validated, id => `store-design-media/shop/${id}/med`);
    assert.equal(normalizeStoreDesign(resolved).sections[1].props.image, `store-design-media/shop/${mediaId}/med`);
    assert.equal(normalizeStoreDesign(resolved).sections.find(section => section.type === "categories").props.items[0].image, `store-design-media/shop/${mediaId}/med`);
  }
});

test("write contract rejects extra keys, raw paths, unsafe targets, duplicates and overflow", () => {
  const shape = { schemaVersion: STORE_DESIGN_VERSION, templateId: "market" };
  const malformed = [
    { ...shape, theme: { customCss: "display:none" }, sections: [catalog] },
    { ...shape, sections: [catalog, { ...catalog }] },
    { ...shape, sections: [{ ...catalog, enabled: false }] },
    { ...shape, sections: [{ id: "intro", type: "intro", props: {} }] },
    { ...shape, sections: [catalog, { id: "image", type: "image", props: { image: "javascript:alert(1)" } }] },
    { ...shape, sections: [catalog, { id: "banner", type: "banner", props: { buttonTarget: "https://example.invalid/" } }] },
    { ...shape, sections: [catalog, { id: "slides", type: "slideshow", props: { slides: Array(7).fill({ image: mediaId }) } }] },
    { ...shape, sections: [catalog, { id: "products-custom", type: "productCollection", props: { productIds: [productId, productId] } }] },
    { ...shape, sections: [catalog, ...Array.from({ length: 32 }, (_, index) => ({ id: `text-${index}`, type: "text", props: {} }))] }
  ];
  for (const input of malformed) assert.equal(storeDesignContract.safeParse(input).success, false);
  assert.deepEqual(storeDesignReferences(storeDesignContract.parse({
    ...shape, sections: [catalog, { id: "image", type: "image", enabled: false, props: { image: mediaId } }]
  }), { visibleOnly: true }), { mediaIds: [], productIds: [] });
});
