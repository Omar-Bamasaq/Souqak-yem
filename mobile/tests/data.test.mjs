import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient } from '../src/api/client.ts';
import { developmentOrigin, resolveApiOrigin } from '../src/api/config.ts';
import { decodeCategories } from '../src/api/contracts.ts';
import { ApiError } from '../src/api/errors.ts';
import { retryAfterMs, retryDelay, shouldRetry } from '../src/api/retry.ts';
import { decodeCategorySnapshot } from '../src/data/category-cache.ts';

const sample = { id: 'example', slug: 'example', name: 'عينة', adCount: 0 };
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers });
const makeClient = (transport, overrides) => createApiClient({ development: true, transport, ...overrides });

test('development defaults to loopback; release permits only the known HTTPS origin', async () => {
  assert.equal(resolveApiOrigin(undefined, true), developmentOrigin);
  assert.equal(resolveApiOrigin(undefined, false), 'https://api.souqak-yem.com');
  for (const url of ['https://api.souqak-yem.com.other.test', 'https://api.souqak-yem.com@other.test', developmentOrigin, 'https://api.souqak-yem.com/api']) {
    assert.equal(resolveApiOrigin(url, false), null);
  }
  const client = makeClient(() => assert.fail('unapproved request was sent'), { configuredOrigin: 'http://192.168.0.2:5000' });
  await assert.rejects(client.categories(), { kind: 'configuration' });
});

test('the release performance profile accepts only the USB loopback origin', async () => {
  assert.equal(resolveApiOrigin(undefined, false, true), developmentOrigin);
  for (const configuredOrigin of ['https://api.souqak-yem.com', 'http://192.168.0.2:5000', 'http://127.0.0.1:8081']) {
    const client = createApiClient({ development: false, localPerformance: true, configuredOrigin,
      transport: () => assert.fail('unexpected network request') });
    await assert.rejects(client.categories(), { kind: 'configuration' });
  }
});

test('public paths send GET requests with cookies and redirects disabled', async () => {
  const calls = [];
  const client = makeClient(async (url, options) => {
    calls.push(url);
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    if (url.endsWith('/liveness')) return json({ ok: true, ts: new Date().toISOString() });
    if (url.endsWith('/readiness')) return json({ ok: false }, 503);
    return json([{ ...sample, image: 'ignored' }]);
  });
  assert.deepEqual(await client.categories(), [sample]);
  assert.equal((await client.liveness()).ok, true);
  assert.deepEqual(await client.readiness(), { ok: false });
  assert.deepEqual(calls, ['/api/categories/main', '/api/health/liveness', '/api/health/readiness'].map((path) => developmentOrigin + path));
});

test('invalid JSON, invalid contract and duplicate category IDs are rejected', async () => {
  for (const response of [
    new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    new Response('{', { headers: { 'content-type': 'application/json' } }),
    json([{ ...sample, adCount: -1 }]),
    json([sample, sample]),
  ]) {
    await assert.rejects(makeClient(async () => response).categories(), { kind: 'invalid' });
  }
});

test('timeout and external cancellation interrupt the transport and have different kinds', async () => {
  const waitForAbort = (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });
  await assert.rejects(makeClient(waitForAbort, { timeout: 10 }).categories(), { kind: 'timeout' });
  const controller = new AbortController();
  const request = makeClient(waitForAbort).categories(controller.signal);
  controller.abort();
  await assert.rejects(request, { kind: 'cancelled' });
});

test('HTTP failures are classified; Retry-After prevents calls during the cooldown', async () => {
  for (const [status, kind] of [[401, 'unauthorized'], [403, 'forbidden'], [404, 'missing'], [502, 'server']]) {
    await assert.rejects(makeClient(async () => json({}, status)).categories(), { status, kind });
  }
  let calls = 0;
  const client = makeClient(async () => {
    calls++;
    return json({ retryAfter: 50 }, 429, { 'Retry-After': '90' });
  });
  await assert.rejects(client.categories(), (error) => {
    assert.equal(error.kind, 'rateLimit');
    assert.ok(error.retryAt - Date.now() > 89_000);
    assert.equal(shouldRetry(0, error), false);
    return true;
  });
  await assert.rejects(client.liveness(), { kind: 'rateLimit' });
  assert.equal(calls, 1);
  const now = Date.UTC(2026, 0, 1);
  assert.equal(retryAfterMs(new Date(now + 20_000).toUTCString(), {}, now), 20_000);
  assert.equal(retryAfterMs(null, { retryAfter: 8 }, now), 8000);
  assert.equal(retryDelay(0, new ApiError('rateLimit', 429, now + 5000), now), 5000);
});

test('React Query coalesces concurrent requests and serves a fresh entry without refetching', async () => {
  const cache = new QueryClient();
  let calls = 0;
  const options = { queryKey: ['categories'], staleTime: 60_000, queryFn: async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return [sample];
  } };
  assert.deepEqual(await Promise.all([cache.fetchQuery(options), cache.fetchQuery(options)]), [[sample], [sample]]);
  await cache.fetchQuery(options);
  assert.equal(calls, 1);
  cache.clear();
});

test('transient reads are bounded and permanent failures are ineligible', async () => {
  const cache = new QueryClient();
  let calls = 0;
  await assert.rejects(cache.fetchQuery({
    queryKey: ['temporary'], retry: shouldRetry, retryDelay: 0,
    queryFn: async () => { calls++; throw new ApiError('network'); },
  }), { kind: 'network' });
  assert.equal(calls, 2);
  assert.equal(shouldRetry(0, new ApiError('forbidden')), false);
  assert.equal(shouldRetry(0, new ApiError('invalid')), false);
  cache.clear();
});

test('category snapshots are validated, isolated by origin, and expire', () => {
  const snapshot = { origin: developmentOrigin, updatedAt: 1000, items: [sample] };
  assert.deepEqual(decodeCategorySnapshot(snapshot, developmentOrigin, 2000), snapshot);
  assert.equal(decodeCategorySnapshot(snapshot, 'https://api.souqak-yem.com', 2000), undefined);
  assert.equal(decodeCategorySnapshot(snapshot, developmentOrigin, 0), undefined);
  assert.equal(decodeCategorySnapshot(snapshot, developmentOrigin, 8 * 86_400_000), undefined);
  assert.equal(decodeCategorySnapshot({ ...snapshot, items: [{}] }, developmentOrigin, 2000), undefined);
  assert.deepEqual(decodeCategories([]), []);
});
