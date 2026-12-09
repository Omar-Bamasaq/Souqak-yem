import { STORE_DESIGN_TEMPLATES } from "../utils/storeDesign.js";

export const MAX_SECTIONS = 32;
export const RECOVERY_VERSION = 1;

export const ELEMENTS = {
  banner: { title: "بنر رئيسي", icon: "banner", sample: { title: "تشكيلة جديدة", text: "اكتشف اختياراتنا لهذا الأسبوع", buttonLabel: "تصفّح المنتجات", buttonTarget: "products" } },
  slideshow: { title: "عرض شرائح", icon: "slides", sample: { autoplay: false, intervalMs: 7000, slides: [{ title: "اختيارات المتجر" }, { title: "تشكيلة الأسبوع" }] } },
  image: { title: "صورة", icon: "image", sample: { image: "", alt: "" } },
  text: { title: "نص", icon: "text", sample: { title: "تعرّف علينا", text: "اكتب شيئًا يميز متجرك." } },
  categories: { title: "تصنيفات مصوّرة", icon: "grid", sample: { title: "تسوّق حسب التصنيف", items: [] } },
  productCollection: { title: "مجموعة منتجات", icon: "box", sample: { title: "مختارات المتجر", source: "recent", productIds: [] } }
};

export const LABELS = { ...Object.fromEntries(Object.entries(ELEMENTS).map(([id, value]) => [id, value.title])),
  intro: "مقدمة المتجر", story: "قصة المتجر", catalog: "الكتالوج" };

export const THEMES = STORE_DESIGN_TEMPLATES;

export function sameDesign(a, b) {
  const stable = (key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]])) : value;
  return JSON.stringify(a, stable) === JSON.stringify(b, stable);
}

export function createElement(type) {
  const id = "section-" + crypto.randomUUID();
  return { id, type, enabled: true, props: structuredClone(ELEMENTS[type].sample) };
}

export function moveElement(design, from, to) {
  if (from === to || from < 0 || to < 0 || from >= design.sections.length || to >= design.sections.length) return design;
  const sections = [...design.sections];
  const [section] = sections.splice(from, 1);
  sections.splice(to, 0, section);
  return { ...design, sections };
}

export function recoveryKey(accountId, storeId) {
  return `souqak:studio:v${RECOVERY_VERSION}:${accountId}:${storeId}`;
}

export function getRecovery(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return value?.design?.schemaVersion === 1 && Array.isArray(value.design.sections) && Number.isSafeInteger(value.revision) ? value : null;
  } catch {
    return null;
  }
}

export function findRecovery(storage, scope, ownKey) {
  try {
    const keys = [ownKey, ...Array.from({ length: storage.length }, (_, index) => storage.key(index))
      .filter(key => key?.startsWith(scope + ":") && key !== ownKey)];
    const entries = keys.flatMap(key => {
      const raw = storage.getItem(key);
      const value = getRecovery(storage, key);
      return value ? [{ key, raw, value }] : [];
    });
    return entries.find(entry => entry.key === ownKey)
      || entries.sort((a, b) => (b.value.savedAt || 0) - (a.value.savedAt || 0))[0]
      || null;
  } catch {
    return null;
  }
}

export function resolveRecovery(remote, recovery) {
  const unsent = recovery && !sameDesign(remote.draft, recovery.design);
  return {
    design: unsent ? recovery.design : remote.draft,
    serverDesign: remote.draft,
    revision: remote.draftRevision,
    releases: remote.releases || [],
    publishedReleaseId: remote.publishedReleaseId,
    pending: recovery?.pending || null,
    conflict: Boolean(unsent && !recovery.pending && recovery.revision !== remote.draftRevision),
    recovered: Boolean(unsent)
  };
}
