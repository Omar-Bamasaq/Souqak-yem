import { GENERAL_STORE_TEMPLATE, getStoreTemplateConfig } from "./storeTemplates.js";

export const STORE_DESIGN_VERSION = 1;
export const STORE_DESIGN_TEMPLATES = Object.freeze({
  market: {
    label: "أُفق", description: "واجهة هادئة وشبكة واضحة للمنتجات", layout: "market",
    presentation: GENERAL_STORE_TEMPLATE,
    primaryColor: "#176b61", secondaryColor: "#172e2a", pageBackgroundColor: "#f1f6f3"
  },
  editorial: {
    label: "دار", description: "بنر تحريري وبطاقات بصور طولية", layout: "editorial",
    presentation: GENERAL_STORE_TEMPLATE,
    primaryColor: "#78532f", secondaryColor: "#382b22", pageBackgroundColor: "#f8f0e5"
  },
  pulse: {
    label: "نبض", description: "بنر مقسوم وبطاقات أفقية سريعة التصفّح", layout: "pulse",
    presentation: GENERAL_STORE_TEMPLATE,
    primaryColor: "#263b9b", secondaryColor: "#172348", pageBackgroundColor: "#edf1fb"
  },
  hearth: {
    label: "بيت", description: "صور مستديرة وتفاصيل دافئة", layout: "hearth",
    presentation: GENERAL_STORE_TEMPLATE,
    primaryColor: "#984d36", secondaryColor: "#452f28", pageBackgroundColor: "#f9eee5"
  }
});

const LEGACY_TEMPLATE_PREFIX = "legacy:";
const DEFAULT_STORE_TEMPLATES = ["market", "editorial", "pulse", "hearth"];
const HTML_ID = /^[a-z][a-z0-9-]{0,63}$/;
const PRODUCT_ID = /^[\da-f]{24}$/i;
const COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
const COLOR_KEYS = [
  "primaryColor", "secondaryColor", "pageBackgroundColor",
  "storeInfoBackgroundColor", "sectionBackgroundColor", "productCardBackgroundColor"
];
const LIMIT_SECTIONS = 32;

function text(value, max = 1200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function media(value, allowLegacyUrls) {
  const ref = text(value, 500).replaceAll("\\", "/");
  if (!ref) return "";
  if (allowLegacyUrls && /^https?:\/\//i.test(ref)) return ref;
  if (/[?#:%]/.test(ref) || ref.startsWith("//") || ref.split("/").some(part => part === ".." || part === ".")) return "";
  return ref;
}

function banner(props, allowLegacyUrls) {
  return {
    title: text(props.title, 100),
    text: text(props.text, 300),
    image: media(props.image, allowLegacyUrls),
    alt: text(props.alt, 160),
    buttonLabel: text(props.buttonLabel, 30),
    buttonTarget: ["products", "story", "contact"].includes(props.buttonTarget) ? props.buttonTarget : "products"
  };
}

function ids(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter(value => typeof value === "string" && PRODUCT_ID.test(value)))].slice(0, 8);
}

export const STORE_DESIGN_SECTIONS = Object.freeze({
  intro: { label: "مقدمة المتجر", normalize: () => ({}) },
  banner: { label: "بنر", normalize: banner },
  story: {
    label: "قصة المتجر",
    normalize: (props, allowLegacyUrls) => ({
      title: text(props.title, 100),
      text: text(props.text),
      images: Array.isArray(props.images) ? props.images.map(value => media(value, allowLegacyUrls)).filter(Boolean).slice(0, 3) : []
    })
  },
  catalog: { label: "كتالوج المنتجات", normalize: () => ({}) },
  productCollection: {
    label: "مجموعة منتجات",
    normalize: (props) => ({
      title: text(props.title, 100), productIds: ids(props.productIds),
      source: ["manual", "featured", "recent", "discounts"].includes(props.source) ? props.source : "manual"
    })
  },
  categories: {
    label: "فئات المتجر",
    normalize: (props, allowLegacyUrls) => ({
      title: text(props.title, 100),
      items: Array.isArray(props.items) ? props.items.slice(0, 12)
        .filter(item => item && PRODUCT_ID.test(item.categoryId))
        .map(item => ({ categoryId: item.categoryId, image: media(item.image, allowLegacyUrls), alt: text(item.alt, 160) })) : []
    })
  },
  text: {
    label: "نص",
    normalize: (props) => ({ title: text(props.title, 100), text: text(props.text) })
  },
  image: {
    label: "صورة",
    normalize: (props, allowLegacyUrls) => ({ image: media(props.image, allowLegacyUrls), alt: text(props.alt, 160) })
  },
  slideshow: {
    label: "عرض شرائح",
    normalize: (props, allowLegacyUrls) => ({
      autoplay: props.autoplay === true,
      intervalMs: Number.isFinite(props.intervalMs) ? Math.min(15000, Math.max(5000, props.intervalMs)) : 7000,
      slides: Array.isArray(props.slides)
        ? props.slides.slice(0, 6).map(slide => banner(slide || {}, allowLegacyUrls)).filter(slide => slide.image || slide.title || slide.text)
        : []
    })
  }
});

export function getStoreDesignPresentation(templateId) {
  if (Object.hasOwn(STORE_DESIGN_TEMPLATES, templateId)) return STORE_DESIGN_TEMPLATES[templateId];
  if (typeof templateId === "string" && templateId.startsWith(LEGACY_TEMPLATE_PREFIX)) {
    const presentation = templateId.slice(LEGACY_TEMPLATE_PREFIX.length);
    try {
      getStoreTemplateConfig(presentation);
      return { ...STORE_DESIGN_TEMPLATES.market, presentation };
    } catch {
      // Unknown legacy templates can still render their content using the default presentation.
    }
  }
  return STORE_DESIGN_TEMPLATES.market;
}

export function getDefaultStoreTemplateId(storeId) {
  const value = typeof storeId === "string" ? storeId.toLowerCase() : "";
  if (!value) return DEFAULT_STORE_TEMPLATES[0];
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return DEFAULT_STORE_TEMPLATES[(hash >>> 0) % DEFAULT_STORE_TEMPLATES.length];
}

export function normalizeStoreDesign(input, { allowLegacyUrls = false } = {}) {
  if (input?.schemaVersion !== STORE_DESIGN_VERSION || !Array.isArray(input.sections)) return null;
  const templateId = typeof input.templateId === "string"
    && (Object.hasOwn(STORE_DESIGN_TEMPLATES, input.templateId) || input.templateId.startsWith(LEGACY_TEMPLATE_PREFIX))
    ? input.templateId : "market";
  const theme = Object.fromEntries(COLOR_KEYS.flatMap((key) => {
    const color = input.theme?.[key];
    if (typeof color !== "string" || !COLOR.test(color)) return [];
    return [[key, color.length === 4 ? `#${[...color.slice(1)].map(digit => digit + digit).join("")}` : color]];
  }));
  for (const [key, options] of Object.entries({
    font: ["default", "cairo", "tajawal"], cardStyle: ["default", "soft", "square"],
    spacing: ["default", "compact", "spacious"]
  })) {
    if (options.includes(input.theme?.[key])) theme[key] = input.theme[key];
  }
  const usedIds = new Set(["products", "store-contact"]);
  const sections = [];
  let hasCatalog = false;

  for (const section of input.sections.slice(0, LIMIT_SECTIONS)) {
    if (!section || !Object.hasOwn(STORE_DESIGN_SECTIONS, section.type)) continue;
    if (section.type === "catalog") {
      if (!hasCatalog) sections.push({ id: "products", type: "catalog", enabled: true, props: {} });
      hasCatalog = true;
      continue;
    }
    const { id, type } = section;
    if (typeof id !== "string" || !HTML_ID.test(id) || usedIds.has(id)) continue;
    usedIds.add(id);
    sections.push({
      id,
      type,
      enabled: section.enabled !== false,
      props: STORE_DESIGN_SECTIONS[type].normalize(section.props || {}, allowLegacyUrls)
    });
  }

  if (!hasCatalog) sections.push({ id: "products", type: "catalog", enabled: true, props: {} });
  return { schemaVersion: STORE_DESIGN_VERSION, templateId, theme: Object.keys(theme).length ? theme : null, sections };
}

export function adaptLegacyStoreDesign(store) {
  const advanced = store?.advancedCustomizationEnabled ? store.advancedCustomization : null;
  const templateKey = store?.activity?.templateKey || GENERAL_STORE_TEMPLATE;
  const sections = {
    intro: { type: "intro" },
    hero: { type: "banner", props: advanced?.hero },
    story: { type: "story", props: advanced?.story },
    featuredProducts: {
      type: "productCollection",
      props: { productIds: advanced?.featuredProductIds || advanced?.featuredProducts?.map(product => String(product._id)) }
    },
    products: { type: "catalog" }
  };
  const hidden = new Set(Array.isArray(advanced?.hiddenSections) ? advanced.hiddenSections : []);
  const order = Array.isArray(advanced?.sectionOrder) ? advanced.sectionOrder : ["intro", "products"];

  return normalizeStoreDesign({
    schemaVersion: STORE_DESIGN_VERSION,
    templateId: LEGACY_TEMPLATE_PREFIX + templateKey,
    theme: advanced,
    sections: order.filter(id => Object.hasOwn(sections, id)).map(id => ({
      id: id === "featuredProducts" ? "featured-products" : id,
      ...sections[id],
      enabled: !hidden.has(id)
    }))
  }, { allowLegacyUrls: true });
}

export function resolveStorefrontDesign(store) {
  const published = store?.customizationEnabled === true && store?.advancedCustomizationEnabled === true
    ? normalizeStoreDesign(store.publishedDesign, { allowLegacyUrls: true })
    : null;
  const defaultDesign = normalizeStoreDesign(store?.defaultDesign, { allowLegacyUrls: true });
  if (published) return published;
  if (defaultDesign) return defaultDesign;
  return { ...adaptLegacyStoreDesign(store), templateId: getDefaultStoreTemplateId(store?._id) };
}

export function getStoreDesignColors(design, store) {
  const defaults = getStoreDesignPresentation(design.templateId);
  const storefrontColor = design.theme?.primaryColor
    || (design.templateId.startsWith(LEGACY_TEMPLATE_PREFIX) ? store?.primaryColor : defaults.primaryColor)
    || defaults.primaryColor;
  const color = COLOR.test(storefrontColor) ? storefrontColor : "#0b89ed";
  const expanded = color.length === 4 ? `#${[...color.slice(1)].map(digit => digit + digit).join("")}` : color;
  const channels = [1, 3, 5].map(index => parseInt(expanded.slice(index, index + 2), 16) / 255);
  const luminance = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const brightness = 0.2126 * luminance[0] + 0.7152 * luminance[1] + 0.0722 * luminance[2];
  const contrastWithWhite = 1.05 / (brightness + 0.05);
  const contrastWithDark = (brightness + 0.05) / 0.0592; // #111827 relative luminance + 0.05
  return { storefrontColor: expanded, storefrontTextColor: contrastWithDark >= contrastWithWhite ? "#111827" : "#ffffff" };
}

export function safeStoreWebLink(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
