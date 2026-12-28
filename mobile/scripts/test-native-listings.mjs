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
  const { password, access } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const db = await MongoClient.connect(profile.mongo);
  const users = db.db().collection('users');
  const ads = db.db().collection('ads');
  const name = 'Nat-Publication-' + randomUUID().slice(0, 8);
  const userId = new ObjectId();
  const adId = new ObjectId();
  const linkedAd = new ObjectId();
  const source = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(source, 'Start the isolated API with market fixtures');
  const { nat005Fixture, ...listing } = source;
  t.after(async () => {
    await ads.deleteOne({ _id: adId });
    await ads.deleteOne({ _id: linkedAd });
    await db.db().collection('conversations').deleteMany({ adId: linkedAd });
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
  assert.equal(sold.filter((value) => value.status === 'fulfilled').length, 2);
  assert.equal((await ads.findOne({ _id: adId })).status, 'sold');
  await assert.rejects(api.ownAdAction(id, 'republish', seller.accessToken), { status: 409 });
  await api.ownAdAction(id, 'archive', seller.accessToken);
  assert.equal((await api.ownAds('', seller.accessToken)).find((item) => item.id === id)?.archived, true);
  await api.ownAdAction(id, 'delete', seller.accessToken);
  assert.ok(!(await api.ownAds('', seller.accessToken)).some((item) => item.id === id));
  assert.equal((await ads.findOne({ _id: adId })).isDeleted, true);

  const buyerId = new ObjectId((await api.nativeMe(member.accessToken)).id);
  await ads.insertOne({ ...listing, _id: linkedAd, userId, storeProfileId: null, status: 'approved', adType: 'sell' });
  const csrf = 'isolated-linked-sale-csrf';
  const jwt = require('jsonwebtoken').sign({ id: String(userId) }, access, { algorithm: 'HS256', expiresIn: '5m' });
  const mark = (price = 1000, buyerType = 'DIRECT') => fetch(`${profile.origin}/api/ads/${linkedAd}/mark-sold`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + jwt, Cookie: 'csrfToken=' + csrf, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
    body: JSON.stringify({ buyerId, buyerType, price, currency: 'SAR' })
  });
  assert.equal((await mark()).status, 409);
  const thread = await api.openConversation(String(linkedAd), member.accessToken);
  assert.deepEqual((await api.ownAdSaleBuyers(String(linkedAd), seller.accessToken)).map(({ id }) => id), [String(buyerId)]);
  await assert.rejects(api.ownAdSaleBuyers(String(linkedAd), member.accessToken), { status: 403 });
  assert.equal((await mark(1000, 'SECURE')).status, 409);
  const replies = await Promise.all([mark(), mark()]);
  assert.ok(replies.every(({ status }) => status === 200));
  const [first, second] = await Promise.all(replies.map((reply) => reply.json()));
  assert.equal(first.ad.soldAt, second.ad.soldAt);
  assert.equal(Object.hasOwn(first.ad, 'directSaleTerms'), false);
  assert.equal((await mark(2000)).status, 409);
  await api.ownAdAction(String(linkedAd), 'sold', seller.accessToken, undefined, String(buyerId));
  await assert.rejects(api.closeConversationSale(thread, 1000, 'SAR', seller.accessToken), { status: 409 });
  assert.equal((await ads.findOne({ _id: linkedAd })).directSaleTerms.price, 1000);
  assert.equal(await db.db().collection('commissions').countDocuments({ adId: linkedAd }), 0);
});

test('isolated commission branch rolls back, then registers a single approved sale', async (t) => {
  assert.equal(process.env.SOUQAK_LOCAL_TEST_PROFILE, 'listings');
  const mongoose = require('mongoose');
  const { recordListingSale } = await import('../../backend/src/services/directListingSale.js');
  await mongoose.connect(profile.mongo);
  t.after(() => mongoose.disconnect());
  const database = mongoose.connection.db;
  const ads = database.collection('ads');
  const commissions = database.collection('commissions');
  const sales = database.collection('soldlistings');
  const source = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(source);
  const { nat005Fixture, ...listing } = source;
  const adId = new ObjectId();
  await ads.insertOne({ ...listing, _id: adId, status: 'approved', sold: false, adType: 'sell' });
  await mongoose.model('SoldListing').init();
  const input = { adId, sellerId: listing.userId, price: 1000, currency: 'SAR' };
  const complete = () => mongoose.connection.transaction((session) =>
    recordListingSale(input, session, { commissionEnabled: true }));
  const { options } = await database.listCollections({ name: 'soldlistings' }).next();
  try {
    await database.command({ collMod: 'soldlistings', validator: { adId: { $ne: adId } } });
    await assert.rejects(complete(), { code: 121 });
    assert.equal((await ads.findOne({ _id: adId })).sold, false);
    assert.equal(await commissions.countDocuments({ adId }), 0);
  } finally {
    await database.command({ collMod: 'soldlistings', validator: options.validator ?? {},
      validationLevel: options.validationLevel ?? 'strict', validationAction: options.validationAction ?? 'error' });
  }
  const results = await Promise.all([complete(), complete()]);
  assert.equal(results.filter(({ replayed }) => !replayed).length, 1);
  assert.equal(await commissions.countDocuments({ adId }), 1);
  assert.equal(await sales.countDocuments({ adId }), 1);
  assert.equal((await commissions.findOne({ adId })).commissionAmount, 10);
  assert.equal((await sales.findOne({ adId })).price, 1000);
  await assert.rejects(mongoose.connection.transaction((session) =>
    recordListingSale({ ...input, price: 2000 }, session, { commissionEnabled: true })), { status: 409 });
});
