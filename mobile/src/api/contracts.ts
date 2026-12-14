export type Category = { id: string; slug: string; name: string; adCount: number };
export type LiveHealth = { ok: true; ts: string };
export type ReadyHealth = { ok: boolean };

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function decodeCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) throw new Error('Expected category list');
  const seen = new Set<string>();
  return value.map((item) => {
    const { id, slug, name, adCount } = asRecord(item) ?? {};
    if (typeof id !== 'string' || !id.trim() || seen.has(id) ||
        typeof slug !== 'string' || !slug.trim() || typeof name !== 'string' || !name.trim() ||
        typeof adCount !== 'number' || !Number.isSafeInteger(adCount) || adCount < 0) {
      throw new Error('Invalid category');
    }
    seen.add(id);
    return { id, slug, name, adCount };
  });
}

export function decodeLiveness(value: unknown): LiveHealth {
  const health = asRecord(value);
  if (health?.ok !== true || typeof health.ts !== 'string' || !Number.isFinite(Date.parse(health.ts))) {
    throw new Error('Invalid liveness response');
  }
  return { ok: true, ts: health.ts };
}

export function decodeReadiness(value: unknown): ReadyHealth {
  const health = asRecord(value);
  if (typeof health?.ok !== 'boolean') throw new Error('Invalid readiness response');
  return { ok: health.ok };
}
