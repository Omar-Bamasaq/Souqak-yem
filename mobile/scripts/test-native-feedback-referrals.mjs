import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('Native registration attributes an invite and platform feedback respects anonymity', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const outsider = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const { profile: referralProfile } = await api.referralSummary(owner);
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const name = `NatReferral${String(new ObjectId()).slice(-8)}`;
  const phone = '77' + String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0');
  let user;
  t.after(async () => {
    try {
      if (user) {
        await db.collection('platformreviews').deleteMany({ userId: user });
        await db.collection('referralrelationships').deleteMany({ referredUserId: user });
        await db.collection('referralprofiles').deleteMany({ userId: user });
        await db.collection('authsessions').deleteMany({ userId: user });
        await db.collection('users').deleteOne({ _id: user });
      }
    } finally { await mongo.close(); }
  });
  await api.nativeAccountAction('register', { name, phone, password: 'LocalTestPass123', confirmation: 'LocalTestPass123', acceptedPolicies: true, referralCode: referralProfile.referralCode });
  user = (await db.collection('users').findOne({ phone }))._id;
  const referred = (await api.referralRelationships(owner)).find((row) => row.referredUserId?.id === String(user));
  assert.equal(referred.referredUserId.name, name);
  assert.equal(referred.status, 'ACTIVE');
  assert.ok(!(await api.referralRelationships(outsider)).some((row) => row._id === referred._id));
  const member = (await api.nativeLogin({ identifier: phone, mode: 'identifier', password: 'LocalTestPass123' })).accessToken;
  const payload = { rating: 4, comment: 'Isolated Native feedback', category: 'UI_UX', isAnonymous: true };
  const review = await api.submitPlatformReview(payload, member);
  assert.equal(review.platform, 'mobile');
  const publicReview = (await api.platformReviews()).find((row) => row._id === review._id);
  assert.ok(publicReview);
  assert.equal(publicReview.userId._id, undefined);
  assert.equal(publicReview.comment, payload.comment);
  await assert.rejects(api.submitPlatformReview(payload, member), { status: 429 });
});
