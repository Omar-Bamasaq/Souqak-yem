import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession } from '../src/auth/session.ts';
import { ApiError } from '../src/api/errors.ts';

const user = { id: 'synthetic', name: 'Test', email: 'example@example.invalid', phone: null };
const tokens = { accessToken: 'memory', refreshToken: 'rotated' };

function fixture(api = {}, value = { active: 'saved', pending: [] }) {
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
    storage: { read: async () => saved, write: async (next) => { saved = next; } },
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
