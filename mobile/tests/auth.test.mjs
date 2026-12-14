import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, readStoreEligibility } from '../src/auth/session.ts';
import { ApiError } from '../src/api/errors.ts';

const user = { id: 'synthetic', name: 'Test', email: 'example@example.invalid', phone: null };
const tokens = { accessToken: 'memory', refreshToken: 'rotated' };

function fixture(api = {}, value = { active: 'saved', pending: [] }, storage = {}) {
  let saved = value;
  let state;
  let cleared = 0;
  const session = createSession({
    api: {
      nativeLogin: async () => tokens,
      nativeRefresh: async () => tokens,
      nativeMe: async () => user,
      nativeLogout: async () => {},
      ...api,
    },
    storage: { read: async () => saved, write: async (next) => { saved = next; }, ...storage },
    onState: (next) => { state = next; },
    clearPrivate: () => { cleared++; },
  });
  return { session, saved: () => saved, state: () => state, cleared: () => cleared };
}

test('restore coalesces refresh and verifies identity before publishing the authenticated user', async () => {
  let calls = 0;
  const instance = fixture({ nativeRefresh: async () => { calls++; return tokens; } });
  await Promise.all([instance.session.restore(), instance.session.restore()]);
  assert.equal(calls, 1);
  assert.deepEqual(instance.state(), { kind: 'authenticated', user });
  assert.equal(instance.saved().active, tokens.refreshToken);
  assert.equal(Object.hasOwn(instance.saved(), 'accessToken'), false);
});

test('expired access renews once across concurrent reads', async () => {
  let calls = 0;
  const instance = fixture({ nativeRefresh: async () => ({ accessToken: `access${++calls}`, refreshToken: `r${calls}` }) });
  await instance.session.restore();
  const read = (token) => {
    if (token === 'access1') throw new ApiError('unauthorized', 401, undefined, 'TOKEN_EXPIRED');
    return token;
  };
  assert.deepEqual(await Promise.all([instance.session.read(read), instance.session.read(read)]), ['access2', 'access2']);
  assert.equal(calls, 2);
});

test('network, rate limit, and server failures preserve the encrypted active refresh token', async () => {
  for (const kind of ['network', 'rateLimit', 'server']) {
    const instance = fixture({ nativeRefresh: async () => { throw new ApiError(kind); } });
    await instance.session.restore();
    assert.equal(instance.state().kind, 'unavailable');
    assert.equal(instance.saved().active, 'saved');
  }
});

test('definite rotation conflict ends local access and schedules remote revocation', async () => {
  const sent = [];
  const instance = fixture({
    nativeRefresh: async () => { throw new ApiError('request', 409, undefined, 'SESSION_TOKEN_ROTATED'); },
    nativeLogout: async (token) => { sent.push(token); },
  });
  await instance.session.restore();
  await instance.session.flushPending();
  assert.equal(instance.state().kind, 'expired');
  assert.deepEqual(sent, ['saved']);
  assert.deepEqual(instance.saved(), { active: null, pending: [] });
});

test('offline logout persists a revocation-only record and rejects a late refresh', async () => {
  let finish;
  const instance = fixture({
    nativeRefresh: () => new Promise((resolve) => { finish = resolve; }),
    nativeLogout: async () => { throw new ApiError('network'); },
  });
  const pending = instance.session.restore();
  await new Promise((resolve) => setImmediate(resolve));
  await instance.session.logout();
  finish(tokens);
  await pending;
  assert.equal(instance.state().kind, 'guest');
  assert.equal(instance.cleared(), 1);
  assert.deepEqual(instance.saved(), { active: null, pending: ['saved'] });
});

test('logout blocks restoration before a failed secure write and still attempts remote revocation', async () => {
  let blocked = false;
  let saved = { active: 'saved', pending: [] };
  const sent = [];
  const storage = {
    read: async () => blocked ? { active: null, pending: [saved.active] } : saved,
    write: async (value) => {
      if (!value.active) throw new Error('SecureStore write and delete failed');
      saved = value;
    },
    blockRestore: () => { blocked = true; },
  };
  const instance = fixture({ nativeLogout: async (token) => { sent.push(token); } }, undefined, storage);
  await instance.session.restore();
  await instance.session.logout();
  await assert.rejects(instance.session.flushPending(), /SecureStore write and delete failed/);
  assert.equal(blocked, true);
  assert.deepEqual(sent, ['rotated']);
  const restarted = fixture({}, undefined, storage);
  assert.equal(await restarted.session.restore(), null);
  assert.equal(restarted.state().kind, 'guest');
});

test('offline revocations retain a bounded queue including the just-ended session', async () => {
  const pending = Array.from({ length: 12 }, (_, index) => `old-${index}`);
  const instance = fixture({ nativeLogout: async () => { throw new ApiError('network'); } },
    { active: 'saved', pending });
  await instance.session.restore();
  await instance.session.logout();
  assert.deepEqual(instance.saved(), { active: null, pending: [...pending.slice(-7), 'rotated'] });
});

test('an account mutation is never replayed and its late result cannot cross logout', async () => {
  const instance = fixture();
  await instance.session.restore();
  let calls = 0;
  await assert.rejects(instance.session.mutate(async () => {
    calls++;
    throw new ApiError('unauthorized', 401, undefined, 'TOKEN_EXPIRED');
  }), { code: 'TOKEN_EXPIRED' });
  assert.equal(calls, 1);

  let finish;
  const previous = instance.session.mutate(() => new Promise((resolve) => { finish = resolve; }));
  await instance.session.logout();
  await instance.session.login({ identifier: 'Another account', mode: 'identifier', password: 'example' });
  finish({ previousAccount: true });
  await assert.rejects(previous, { kind: 'cancelled' });
});

test('a network failure cannot overwrite confirmed store eligibility with ineligibility', async () => {
  const types = ['store', 'family-production'];
  assert.deepEqual(await readStoreEligibility(types, async () => false), []);
  assert.deepEqual(await readStoreEligibility(types, async () => true), types);
  await assert.rejects(readStoreEligibility(types, async (type) => {
    if (type === 'store') throw new ApiError('network');
    return false;
  }), { kind: 'network' });
});
