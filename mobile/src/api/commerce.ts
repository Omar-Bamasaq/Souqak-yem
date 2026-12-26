import { asRecord } from './contracts.ts';

export function records(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid commerce list');
  return value.map(record);
}

export function record(value: unknown) {
  const result = asRecord(value);
  if (!result) throw new Error('Invalid commerce record');
  return result;
}

export const label = (value: unknown) => typeof value === 'string' ? value : '';

export function amount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('ar') : '—';
}

export const decodeWallet = (value: unknown) => records(record(value).balances);
export const decodeCommissions = (value: unknown) => records(record(value).items);

export function decodeQuotePage(value: unknown) {
  const page = record(value);
  if (typeof page.pages !== 'number' || !Number.isSafeInteger(page.pages)) throw new Error('Invalid quote pagination');
  return { items: records(page.items), pages: page.pages };
}
