import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('native listing discussion uses the existing guest and authenticated contracts', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const session = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  let commentId;
  let contactFixtureId;
  const reportDetails = `native-local-test-${new ObjectId()}`;
  t.after(async () => {
    try {
      if (commentId) await mongo.db().collection('adcomments').deleteOne({ _id: new ObjectId(commentId) });
      if (contactFixtureId) await mongo.db().collection('ads').deleteOne({ _id: contactFixtureId });
      await mongo.db().collection('sellerreports').deleteOne({ details: reportDetails });
    } finally {
      await mongo.close();
    }
  });
  const fixture = await mongo.db().collection('ads').findOne({ nat005Fixture: 0 });
  assert.ok(fixture);
  const adId = String(fixture._id);
  const sellerId = String(fixture.userId);
  const profile = await api.sellerProfile(sellerId, 1);
  assert.equal(profile.id, sellerId);
  assert.ok(profile.items.some((item) => item.id === adId));
  const initialFollow = await api.sellerFollow(sellerId, session.accessToken);
  const initialCount = await api.sellerFollowers(sellerId);
  try {
    assert.equal(await api.sellerFollow(sellerId, session.accessToken, true), !initialFollow);
    assert.equal(await api.sellerFollow(sellerId, session.accessToken), !initialFollow);
    assert.equal(await api.sellerFollowers(sellerId), initialCount + (initialFollow ? -1 : 1));
  } finally {
    if (await api.sellerFollow(sellerId, session.accessToken) !== initialFollow) {
      await api.sellerFollow(sellerId, session.accessToken, true);
    }
  }
  assert.ok(Array.isArray((await api.sellerReviews(sellerId)).items));
  await api.reportSeller(sellerId, { category: 'fraud', reason: 'حساب وهمي', details: reportDetails }, session.accessToken);
  const report = await mongo.db().collection('sellerreports').findOne({ details: reportDetails });
  assert.equal(String(report?.sellerId), sellerId);
  await assert.rejects(api.postListingComment(adId, 'تعليق دون جلسة', 'invalid'), (error) => error.status === 401);
  const comment = await api.postListingComment(adId, 'تعليق من اختبار سوقك المعزول', session.accessToken);
  commentId = comment.id;
  const page = await api.listingComments(adId, 1);
  assert.equal(page.page, 1);
  assert.ok(page.items.some((item) => item.id === comment.id && item.text === comment.text));
  const { _id, nat005Fixture, ...listing } = fixture;
  contactFixtureId = new ObjectId();
  const ads = mongo.db().collection('ads');
  await ads.insertOne({ ...listing, _id: contactFixtureId, adType: 'sell', storeProfileId: null, isWelcomePromoted: false,
    phoneClicks: 0, whatsappClicks: 0, contactInfo: { showPhone: true, phone: '+967777123456', showWhatsApp: false } });
  const contactId = String(contactFixtureId);
  assert.deepEqual((await api.ad(contactId)).contact.phones, ['+967777123456']);
  await assert.rejects(api.trackAdContact(contactId, 'phone', 'invalid'), (error) => error.status === 401);
  await assert.rejects(api.trackAdContact(contactId, 'whatsapp', session.accessToken), (error) => error.status === 404);
  await api.trackAdContact(contactId, 'phone', session.accessToken);
  await Promise.all([api.trackAdContact(contactId, 'phone'), api.trackAdContact(contactId, 'phone')]);
  await assert.rejects(api.trackAdContact(contactId, 'whatsapp'), { status: 404 });
  assert.equal((await ads.findOne({ _id: contactFixtureId })).phoneClicks, 3);
  await ads.updateOne({ _id: contactFixtureId }, { $set: { isArchived: true } });
  await assert.rejects(api.trackAdContact(contactId, 'phone', session.accessToken), (error) => error.status === 404);
});
