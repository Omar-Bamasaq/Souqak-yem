import { ApiError } from './errors.ts';
import { asRecord } from './contracts.ts';

export function retryAfterMs(header: string | null, body: unknown, now = Date.now()): number | undefined {
  if (header?.trim()) {
    const value = header.trim();
    if (/^\d+$/.test(value)) {
      const seconds = Number(value);
      if (Number.isSafeInteger(seconds) && seconds <= Number.MAX_SAFE_INTEGER / 1000) return seconds * 1000;
    } else {
      const date = Date.parse(value);
      if (Number.isFinite(date)) return Math.max(0, date - now);
    }
  }
  const seconds = asRecord(body)?.retryAfter;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 &&
    seconds <= Number.MAX_SAFE_INTEGER / 1000 ? seconds * 1000 : undefined;
}

export function shouldRetry(failureCount: number, error: unknown, now = Date.now()) {
  if (failureCount >= 1 || !(error instanceof ApiError)) return false;
  if (error.retryAt !== undefined && error.retryAt - now > 30_000) return false;
  return ['network', 'timeout', 'rateLimit', 'server'].includes(error.kind);
}

export function retryDelay(_attempt: number, error: unknown, now = Date.now()) {
  return error instanceof ApiError && error.retryAt !== undefined ? Math.max(0, error.retryAt - now) : 1000;
}
