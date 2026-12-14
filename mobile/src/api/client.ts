import { resolveApiOrigin } from './config.ts';
import { decodeCategories, decodeLiveness, decodeReadiness } from './contracts.ts';
import { ApiError, kindForStatus } from './errors.ts';
import { retryAfterMs } from './retry.ts';

type Transport = (url: string, options: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'headers' | 'json'>>;

export function createApiClient({
  configuredOrigin, development, transport, timeout = 8000,
}: {
  configuredOrigin?: string;
  development: boolean;
  transport: Transport;
  timeout?: number;
}) {
  const origin = resolveApiOrigin(configuredOrigin, development);
  let rateLimitedUntil = 0;

  async function read<T>(
    path: '/api/categories/main' | '/api/health/liveness' | '/api/health/readiness',
    decode: (value: unknown) => T,
    signal?: AbortSignal,
    acceptUnready = false,
  ): Promise<T> {
    if (signal?.aborted) throw new ApiError('cancelled');
    if (!origin) throw new ApiError('configuration');
    if (rateLimitedUntil > Date.now()) throw new ApiError('rateLimit', 429, rateLimitedUntil);

    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; cancel(); }, timeout);
    try {
      const response = await transport(origin + path, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal,
      });
      if (!response.ok && !(acceptUnready && response.status === 503)) {
        const header = response.headers.get('Retry-After');
        const limited = response.status === 429;
        const body = limited ? await response.json().catch(() => undefined) : undefined;
        const wait = retryAfterMs(header, body) ?? (limited ? 5000 : undefined);
        const retryAt = wait === undefined ? undefined : Date.now() + wait;
        if (limited && retryAt !== undefined) rateLimitedUntil = Math.max(rateLimitedUntil, retryAt);
        throw new ApiError(kindForStatus(response.status), response.status, retryAt);
      }
      try {
        const contentType = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
        if (contentType !== 'application/json') throw new Error('Expected JSON');
        const decoded = decode(await response.json());
        if (controller.signal.aborted) throw new Error('Aborted');
        return decoded;
      } catch {
        throw new ApiError('invalid', response.status);
      }
    } catch (error) {
      if (timedOut) throw new ApiError('timeout');
      if (signal?.aborted) throw new ApiError('cancelled');
      if (error instanceof ApiError) throw error;
      throw new ApiError('network');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    origin,
    categories: (signal?: AbortSignal) => read('/api/categories/main', decodeCategories, signal),
    liveness: (signal?: AbortSignal) => read('/api/health/liveness', decodeLiveness, signal),
    readiness: (signal?: AbortSignal) => read('/api/health/readiness', decodeReadiness, signal, true),
  };
}
