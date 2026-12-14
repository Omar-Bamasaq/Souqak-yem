import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { password, access } = JSON.parse(readFileSync(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient } = require('mongoose').mongo;
const jwt = require('jsonwebtoken');
const hash = (token) => createHash('sha256').update(token).digest('hex');
const call = (path, { body, token, headers } = {}) => fetch('http://127.0.0.1:5000/api/' + path, {
  method: body ? 'POST' : 'GET',
  redirect: 'error',
  headers: {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  },
  body: body ? JSON.stringify(body) : undefined,
  signal: AbortSignal.timeout(8000),
});
const native = (path, options) => call('auth/native/' + path, options);
const login = (identifier, mode = 'identifier') => native('login', { body: { mode, identifier, password } });

test('isolated Express and MongoDB native authentication contract', async (t) => {
  const mongo = new MongoClient('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true', { serverSelectionTimeoutMS: 2000 });
  await mongo.connect();
  t.after(() => mongo.close());
  const sessions = mongo.db().collection('authsessions');
  const users = mongo.db().collection('users');
  const csrf = 'synthetic-double-submit-value';
  const csrfHeaders = { Cookie: `csrfToken=${csrf}`, 'X-CSRF-Token': csrf };

  await t.test('browser and cookie requests cannot use the native router; web still requires CSRF', async () => {
    const body = { mode: 'identifier', identifier: 'Nat-Member', password };
    for (const headers of [{ Origin: 'http://localhost:8081' }, { Cookie: 'accessToken=synthetic' }, { 'Sec-Fetch-Site': 'same-origin' }]) {
      const response = await native('login', { body, headers });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal((await call('auth/phone-login', { body })).status, 403);
  });

  await t.test('identifier and email policy, account status and atomic lockout', async () => {
    for (const [identifier, mode] of [['Nat-Member', 'identifier'], ['770004001', 'identifier'], ['nat004a-owner@example.invalid', 'email']]) {
      const reply = await login(identifier, mode);
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.has('set-cookie'), false);
      const data = await reply.json();
      assert.equal((await native('me', { token: data.accessToken })).status, 200);
      assert.equal((await native('logout', { body: { refreshToken: data.refreshToken } })).status, 204);
    }
    for (const [name, code] of [['Nat-Blocked', 'ACCOUNT_UNAVAILABLE'], ['Nat-Deleted', 'ACCOUNT_UNAVAILABLE'], ['Nat-Reset', 'PASSWORD_RESET_REQUIRED']]) {
      const reply = await login(name);
      assert.equal(reply.status, 403);
      assert.equal((await reply.json()).code, code);
    }
    const reset = await users.findOne({ email: 'nat004a-reset@example.invalid' }, { projection: { _id: 1 } });
    assert.equal(await sessions.countDocuments({ userId: reset._id, appType: 'native', revokedAt: null }), 0);
    const locked = { email: 'nat004a-locked@example.invalid' };
    await users.updateOne(locked, { $set: { loginAttempts: 0 }, $unset: { lockUntil: 1 } });
    try {
      const failures = await Promise.all(Array.from({ length: 5 }, () => native('login', {
        body: { mode: 'identifier', identifier: 'Nat-Locked', password: 'invalid-synthetic-password' },
      })));
      assert.ok(failures.every((response) => response.status === 401 || response.status === 403));
      assert.equal((await (await login('Nat-Locked')).json()).code, 'ACCOUNT_LOCKED');
    } finally {
      await users.updateOne(locked, { $set: { loginAttempts: 0 }, $unset: { lockUntil: 1 } });
    }
  });

  await t.test('auth-version changes invalidate both access and refresh', async () => {
    const response = await login('Nat-Family');
    assert.equal(response.status, 200);
    const data = await response.json();
    const family = { email: 'nat004a-family@example.invalid' };
    await users.updateOne(family, { $inc: { authVersion: 1 } });
    assert.equal((await native('me', { token: data.accessToken })).status, 401);
    assert.equal((await native('refresh', { body: { refreshToken: data.refreshToken } })).status, 401);
  });

  await t.test('refresh rotation, concurrency, replay revocation and expired access token', async () => {
    const loginResponse = await login('Nat-Owner');
    assert.equal(loginResponse.status, 200);
    const initial = await loginResponse.json();
    const claims = jwt.decode(initial.accessToken);
    const expired = jwt.sign({ id: claims.id, sid: claims.sid, appType: 'native' }, access, { expiresIn: -1 });
    assert.equal((await (await native('me', { token: expired })).json()).code, 'TOKEN_EXPIRED');
    const requests = await Promise.all([0, 1].map(() => native('refresh', { body: { refreshToken: initial.refreshToken } })));
    assert.deepEqual(requests.map((response) => response.status).sort(), [200, 409]);
    const replaced = await requests.find((response) => response.ok).json();
    assert.ok(replaced.refreshToken !== initial.refreshToken);
    await sessions.updateOne({ sessionId: claims.sid }, { $set: { previousTokenValidUntil: new Date(0) } });
    assert.equal((await native('refresh', { body: { refreshToken: initial.refreshToken } })).status, 401);
    assert.equal((await native('me', { token: replaced.accessToken })).status, 401);
  });

  await t.test('native scope, dual store eligibility, logout across rotation and refresh context isolation', async () => {
    const initialResponse = await login('Nat-Owner');
    assert.equal(initialResponse.status, 200);
    const initial = await initialResponse.json();
    const ready = await Promise.all(['store', 'family-production'].map((type) =>
      call(`stores/me?storeType=${type}&view=summary`, { token: initial.accessToken })));
    for (const response of ready) {
      assert.equal(response.status, 200);
      const store = await response.json();
      assert.equal(store.status, 'active');
      assert.equal(store.subscriptionStatus, 'active');
    }
    assert.equal((await call('auth/me', { token: initial.accessToken })).status, 403);
    assert.equal((await call('stores/me?storeType=store&view=summary')).status, 401);
    const web = await call('auth/phone-login', { body: { identifier: 'Nat-Member', password }, headers: csrfHeaders });
    assert.equal(web.status, 200);
    assert.equal(Object.hasOwn(await web.json(), 'refreshToken'), false);
    const webRefresh = web.headers.getSetCookie().find((cookie) => cookie.startsWith('refreshToken='))?.split(';')[0].split('=')[1];
    assert.ok(webRefresh);
    assert.equal((await native('refresh', { body: { refreshToken: webRefresh } })).status, 401);
    const pwa = randomBytes(32).toString('base64url');
    const owner = await users.findOne({ name: 'Nat-Owner' });
    const storeProfile = await mongo.db().collection('storeprofiles').findOne({ userId: owner._id, storeType: 'store' });
    await sessions.insertOne({ sessionId: 'nat004a-test-pwa-' + randomBytes(8).toString('hex'),
      appType: 'store-pwa', userId: owner._id, storeProfileId: storeProfile._id,
      currentRefreshTokenHash: hash(pwa), initialRefreshTokenHash: hash(pwa), expiresAt: new Date(Date.now() + 60000) });
    assert.equal((await native('refresh', { body: { refreshToken: pwa } })).status, 401);
    assert.equal((await call('auth/refresh-token', { body: {}, headers: { ...csrfHeaders,
      Cookie: csrfHeaders.Cookie + `; refreshToken=${initial.refreshToken}` } })).status, 401);
    assert.equal((await call(`auth/store-pwa/${storeProfile._id}/refresh-token`, { body: {}, headers: {
      ...csrfHeaders, Origin: 'http://localhost:8081', 'X-Souqak-Store-Pwa-Id': String(storeProfile._id),
      Cookie: csrfHeaders.Cookie + `; storeRefresh_${storeProfile._id}=${initial.refreshToken}`,
    } })).status, 401);
    const refreshed = await native('refresh', { body: { refreshToken: initial.refreshToken } });
    assert.equal(refreshed.status, 200);
    const replacement = await refreshed.json();
    assert.equal((await native('logout', { body: { refreshToken: initial.refreshToken } })).status, 204);
    assert.equal((await native('me', { token: replacement.accessToken })).status, 401);
  });
});
