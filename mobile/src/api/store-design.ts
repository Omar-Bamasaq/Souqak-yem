import { asRecord } from './contracts.ts';

const sections = ['intro', 'banner', 'slideshow', 'story', 'catalog', 'productCollection', 'categories', 'text', 'image'] as const;
type SectionType = (typeof sections)[number];
export type StoreSection = { id: string; type: SectionType; props: Record<string, unknown> };
export const designText = (value: unknown, max = 1200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const designColor = (value: unknown) => typeof value === 'string' && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value) ? value : undefined;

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
    cardStyle: theme?.cardStyle === 'square' ? 'square' : theme?.cardStyle === 'soft' ? 'soft' : 'default',
    spacing: theme?.spacing === 'compact' ? 'compact' : theme?.spacing === 'spacious' ? 'spacious' : 'default',
  };
}
