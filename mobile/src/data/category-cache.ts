import { asRecord, decodeCategories, type Category } from '../api/contracts.ts';

export const categoryPreviewLimit = 12;
const cacheLifetime = 7 * 24 * 60 * 60 * 1000;

export type CategorySnapshot = { origin: string; updatedAt: number; items: Category[] };

export function decodeCategorySnapshot(value: unknown, origin: string, now = Date.now()): CategorySnapshot | undefined {
  const record = asRecord(value);
  if (record?.origin !== origin || typeof record.updatedAt !== 'number' ||
      !Number.isFinite(record.updatedAt) || record.updatedAt > now ||
      record.updatedAt < now - cacheLifetime) return undefined;
  try {
    return { origin, updatedAt: record.updatedAt, items: decodeCategories(record.items).slice(0, categoryPreviewLimit) };
  } catch {
    return undefined;
  }
}
