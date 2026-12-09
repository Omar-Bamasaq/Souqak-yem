import { z } from "zod";

export const STORE_DESIGN_VERSION = 1;
export const STORE_DESIGN_HISTORY_LIMIT = 5;
export const STORE_OBJECT_ID = /^[a-f0-9]{24}$/i;
export const LEGACY_MEDIA_KEYS = ["legacy:hero", "legacy:story-1", "legacy:story-2", "legacy:story-3"];
export const STORE_DESIGN_COLORS = [
  "primaryColor", "secondaryColor", "pageBackgroundColor",
  "storeInfoBackgroundColor", "sectionBackgroundColor", "productCardBackgroundColor"
];

const objectId = z.string().regex(STORE_OBJECT_ID).transform(value => value.toLowerCase());
const media = z.union([z.literal(""), z.enum(LEGACY_MEDIA_KEYS), objectId]);
const text = (length) => z.string().trim().max(length).optional();
const banner = z.strictObject({
  title: text(100), text: text(300), image: media.optional(), alt: text(160),
  buttonLabel: text(30), buttonTarget: z.enum(["products", "story", "contact"]).optional()
});
const theme = z.strictObject({ ...Object.fromEntries(STORE_DESIGN_COLORS.map(key => [
  key, z.string().regex(/^#(?:[\da-f]{3}|[\da-f]{6})$/i).optional()
])), font: z.enum(["default", "cairo", "tajawal"]).optional(),
cardStyle: z.enum(["default", "soft", "square"]).optional(),
spacing: z.enum(["default", "compact", "spacious"]).optional() });
const sectionId = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const section = (type, props) => z.strictObject({
  id: sectionId, type: z.literal(type), enabled: z.boolean().default(true), props
});

export const storeDesignContract = z.strictObject({
  schemaVersion: z.literal(STORE_DESIGN_VERSION),
  templateId: z.string().regex(/^(?:market|editorial|pulse|hearth|legacy:[a-z0-9-]{1,64})$/),
  theme: theme.nullable().default(null),
  sections: z.array(z.discriminatedUnion("type", [
    section("intro", z.strictObject({})),
    section("banner", banner),
    section("story", z.strictObject({ title: text(100), text: text(1200), images: z.array(media).max(3).optional() })),
    section("catalog", z.strictObject({})),
    section("productCollection", z.strictObject({ title: text(100), productIds: z.array(objectId).max(8),
      source: z.enum(["manual", "featured", "recent", "discounts"]).optional() })),
    section("categories", z.strictObject({
      title: text(100),
      items: z.array(z.strictObject({ categoryId: objectId, image: media, alt: text(160) })).max(12).optional()
    })),
    section("text", z.strictObject({ title: text(100), text: text(1200) })),
    section("image", z.strictObject({ image: media, alt: text(160) })),
    section("slideshow", z.strictObject({
      autoplay: z.boolean().optional(), intervalMs: z.number().int().min(5000).max(15000).optional(),
      slides: z.array(banner).max(6)
    }))
  ])).min(1).max(32)
}).superRefine(({ sections }, ctx) => {
  const ids = new Set(["store-contact", "hero-contact"]);
  let catalogs = 0;
  sections.forEach((item, index) => {
    if (ids.has(item.id) || (item.id === "products" && item.type !== "catalog")) {
      ctx.addIssue({ code: "custom", path: ["sections", index, "id"], message: "Duplicate or reserved section ID" });
    }
    ids.add(item.id);
    if (item.type === "catalog") {
      catalogs++;
      if (item.id !== "products" || !item.enabled) {
        ctx.addIssue({ code: "custom", path: ["sections", index], message: "Catalog must be enabled and use the products ID" });
      }
    }
    if (item.type === "productCollection" && new Set(item.props.productIds).size !== item.props.productIds.length) {
      ctx.addIssue({ code: "custom", path: ["sections", index, "props", "productIds"], message: "Duplicate product ID" });
    }
    const categories = item.type === "categories" ? item.props.items || [] : [];
    if (new Set(categories.map(category => category.categoryId)).size !== categories.length) {
      ctx.addIssue({ code: "custom", path: ["sections", index, "props", "items"], message: "Duplicate category ID" });
    }
  });
  if (catalogs !== 1) ctx.addIssue({ code: "custom", path: ["sections"], message: "Exactly one catalog is required" });
});

export function mapStoreDesignMedia(design, mapper, { visibleOnly = false } = {}) {
  return {
    ...design,
    sections: design.sections.map(section => {
      if (visibleOnly && !section.enabled) return { ...section, props: {} };
      const props = section.props || {};
      return {
        ...section,
        props: {
          ...props,
          ...(props.image ? { image: mapper(props.image) } : {}),
          ...(props.images ? { images: props.images.filter(Boolean).map(mapper).filter(Boolean) } : {}),
          ...(props.items ? { items: props.items.map(item => item.image ? { ...item, image: mapper(item.image) } : item) } : {}),
          ...(props.slides ? { slides: props.slides.map(slide => slide.image ? { ...slide, image: mapper(slide.image) } : slide) } : {})
        }
      };
    })
  };
}

export function storeDesignReferences(design, options) {
  const mediaIds = new Set();
  mapStoreDesignMedia(design, id => {
    mediaIds.add(id);
    return id;
  }, options);
  const productIds = new Set(design.sections.flatMap(section =>
    section.type === "productCollection" && (!options?.visibleOnly || section.enabled) ? section.props?.productIds || [] : []
  ));
  return { mediaIds: [...mediaIds], productIds: [...productIds] };
}
