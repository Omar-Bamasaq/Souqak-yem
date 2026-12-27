import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const bcrypt = require('bcryptjs');

test('personal listing actions retain owner and seller authorization', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const db = await MongoClient.connect(profile.mongo);
  const users = db.db().collection('users');
  const ads = db.db().collection('ads');
  const name = 'Nat-Publication-' + randomUUID().slice(0, 8);
  const userId = new ObjectId();
  const adId = new ObjectId();
  const source = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(source, 'Start the isolated API with market fixtures');
  const { nat005Fixture, ...listing } = source;
  t.after(async () => {
    await ads.deleteOne({ _id: adId });
    await users.deleteOne({ _id: userId });
    await db.close();
  });
  await users.insertOne({ _id: userId, name, email: name.toLowerCase() + '@example.invalid',
    password: await bcrypt.hash(password, 10), role: 'seller', isEmailVerified: true });
  await ads.insertOne({ ...listing, _id: adId, userId, storeProfileId: null, tagNames: [], status: 'rejected' });
  const seller = await api.nativeLogin({ mode: 'identifier', identifier: name, password });
  const member = await api.nativeLogin({ mode: 'identifier', identifier: 'Nat-Member', password });
  t.after(async () => { await api.nativeLogout(seller.refreshToken); await api.nativeLogout(member.refreshToken); });
  const id = String(adId);
  assert.equal((await api.nativeMe(seller.accessToken)).canManageListingPublication, true);
  assert.equal((await api.ownAds('rejected', seller.accessToken)).find((item) => item.id === id)?.status, 'rejected');
  assert.ok(!(await api.ownAds('', member.accessToken)).some((item) => item.id === id));
  await assert.rejects(api.ownAdAction(id, 'delete', member.accessToken), { status: 404 });
  await api.ownAdAction(id, 'republish', seller.accessToken);
  assert.ok(['pending', 'approved'].includes((await api.ownAds('', seller.accessToken)).find((item) => item.id === id)?.status));
  await ads.updateOne({ _id: adId }, { $set: { status: 'approved', adType: 'sell' } });
  await assert.rejects(api.ownAdAction(id, 'sold', member.accessToken), { status: 403 });
  const sold = await Promise.allSettled([api.ownAdAction(id, 'sold', seller.accessToken), api.ownAdAction(id, 'sold', seller.accessToken)]);
  assert.equal(sold.filter((value) => value.status === 'fulfilled').length, 1);
  assert.equal((await ads.findOne({ _id: adId })).status, 'sold');
  await api.ownAdAction(id, 'archive', seller.accessToken);
  assert.equal((await api.ownAds('', seller.accessToken)).find((item) => item.id === id)?.archived, true);
  await api.ownAdAction(id, 'delete', seller.accessToken);
  assert.ok(!(await api.ownAds('', seller.accessToken)).some((item) => item.id === id));
  assert.equal((await ads.findOne({ _id: adId })).isDeleted, true);
});
