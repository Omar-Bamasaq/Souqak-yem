import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const origin = 'http://127.0.0.1:5000';
const api = createApiClient({ configuredOrigin: origin, development: true, transport: fetch });

test('favorites use the native session and preserve the web security boundary', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const tokens = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  t.after(() => api.nativeLogout(tokens.refreshToken));
  const { accessToken } = tokens;
  const { items: [ad] } = await api.ads();
  assert.ok(ad, 'Start the isolated API with market fixtures');
  const original = await api.favorite(ad.id, accessToken);

  for (const [path, headers, expected] of [
    ['/api/auth/native/favorites/' + ad.id, {}, 401],
    ['/api/auth/native/favorites/' + ad.id, { Authorization: 'Bearer ' + accessToken, Origin: origin }, 403],
    ['/api/favorites/' + ad.id, { Authorization: 'Bearer ' + accessToken }, 403],
  ]) {
    const response = await fetch(origin + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}',
    });
    assert.equal(response.status, expected);
  }

  try {
    assert.equal(await api.favorite(ad.id, accessToken, undefined, true), !original);
    assert.equal(await api.favorite(ad.id, accessToken), !original);
    assert.equal((await api.favorites(accessToken)).some((item) => item.id === ad.id), !original);
  } finally {
    if (await api.favorite(ad.id, accessToken) !== original) {
      assert.equal(await api.favorite(ad.id, accessToken, undefined, true), original);
    }
  }
});

test('listing reports require a native session and apply server validation', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const tokens = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  t.after(() => api.nativeLogout(tokens.refreshToken));
  const { items: [ad] } = await api.ads();
  const report = { category: 'محتوى الإعلان', reason: 'قسم خاطئ' };
  const response = await fetch(origin + '/api/auth/native/ads/' + ad.id + '/report', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report),
  });
  assert.equal(response.status, 401);
  await assert.rejects(api.reportAd(ad.id, { ...report, reason: ' ' }, tokens.accessToken), { status: 400 });
  await api.reportAd(ad.id, report, tokens.accessToken);
});
