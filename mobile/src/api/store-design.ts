import { asRecord } from './contracts.ts';

const sections = ['intro', 'banner', 'slideshow', 'story', 'catalog', 'productCollection', 'categories', 'text', 'image'] as const;
type SectionType = (typeof sections)[number];
export type StoreSection = { id: string; type: SectionType; props: Record<string, unknown> };
export const designText = (value: unknown, max = 1200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const designColor = (value: unknown) => typeof value === 'string' && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value) ? value : undefined;
export const storeColorNames = {
  primaryColor: 'اللون الأساسي', secondaryColor: 'اللون الثانوي', pageBackgroundColor: 'خلفية الصفحة',
  storeInfoBackgroundColor: 'خلفية معلومات المتجر', sectionBackgroundColor: 'خلفية الأقسام', productCardBackgroundColor: 'خلفية بطاقات المنتجات',
} as const;
export type StoreColorKey = keyof typeof storeColorNames;

export type StudioDraft = { schemaVersion: 1; templateId: string; sections: (StoreSection & { enabled: boolean })[];
  theme: Record<string, unknown> | null };

export function decodeStudioDraft(value: unknown) {
  const data = asRecord(value);
  const draft = asRecord(data?.draft);
  const draftRevision = data?.draftRevision;
  if (typeof draftRevision !== 'number' || !Number.isSafeInteger(draftRevision) || draftRevision < 0 ||
    draft?.schemaVersion !== 1 || typeof draft.templateId !== 'string' || !Array.isArray(draft.sections)) {
    throw new Error('Invalid studio draft');
  }
  const raw: StudioDraft = { schemaVersion: 1, templateId: draft.templateId, theme: asRecord(draft.theme) ?? null,
    sections: draft.sections.map((entry) => {
      const section = asRecord(entry);
      const type = sections.find((item) => item === section?.type);
      if (!section || !type || typeof section.id !== 'string' || !asRecord(section.props)) throw new Error('Invalid studio section');
      return { id: section.id, type, enabled: section.enabled !== false, props: asRecord(section.props)! };
    }) };
  const releases = Array.isArray(data?.releases) ? data.releases.flatMap((entry) => {
    const release = asRecord(entry);
    return typeof release?.releaseId === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(release.releaseId)
      ? [{ id: release.releaseId, date: typeof release.createdAt === 'string' ? release.createdAt : '' }] : [];
  }) : undefined;
  return { draft: raw, revision: draftRevision, releases };
}

export function storeDesignFont(value: unknown): 'cairo' | 'tajawal' | 'default' {
  return value === 'cairo' || value === 'tajawal' ? value : 'default';
}

export function decodeStoreDesign(input: unknown) {
  const data = asRecord(input);
  if (data?.schemaVersion !== 1 || !Array.isArray(data.sections)) return null;
  const seen = new Set<string>();
  const visible: StoreSection[] = [];
  for (const entry of data.sections.slice(0, 32)) {
    const section = asRecord(entry);
    const type = sections.find((candidate) => candidate === section?.type);
    if (!type || section?.enabled === false) continue;
    const id = type === 'catalog' ? 'products' : section?.id;
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || seen.has(id) ||
        (type !== 'catalog' && ['products', 'store-contact'].includes(id))) continue;
    seen.add(id);
    visible.push({ id, type, props: asRecord(section?.props) ?? {} });
  }
  if (!seen.has('products')) visible.push({ id: 'products', type: 'catalog', props: {} });
  const theme = asRecord(data.theme);
  return {
    sections: visible, templateId: designText(data.templateId, 100), primaryColor: designColor(theme?.primaryColor),
    secondaryColor: designColor(theme?.secondaryColor), pageBackgroundColor: designColor(theme?.pageBackgroundColor),
    storeInfoBackgroundColor: designColor(theme?.storeInfoBackgroundColor), sectionBackgroundColor: designColor(theme?.sectionBackgroundColor),
    productCardBackgroundColor: designColor(theme?.productCardBackgroundColor),
    cardStyle: theme?.cardStyle === 'square' ? 'square' : theme?.cardStyle === 'soft' ? 'soft' : 'default',
    spacing: theme?.spacing === 'compact' ? 'compact' : theme?.spacing === 'spacious' ? 'spacious' : 'default',
    font: storeDesignFont(theme?.font),
  };
}
