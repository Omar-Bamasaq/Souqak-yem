import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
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
const sharp = require('sharp');

test('native publishing uses phone verification, multipart images and server review rules', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const client = await MongoClient.connect(profile.mongo);
  const db = client.db();
  const id = new ObjectId();
  const name = 'Nat-Compose-' + randomUUID().slice(0, 8);
  const phone = '77' + String(randomBytes(4).readUInt32BE() % 10_000_000).padStart(7, '0');
  const source = await db.collection('ads').findOne({ nat005Fixture: 0 });
  assert.ok(source, 'Start the isolated API with market fixtures');
  const users = db.collection('users');
  await users.insertOne({ _id: id, name, email: name.toLowerCase() + '@example.invalid',
    password: await bcrypt.hash(password, 10), role: 'user', isEmailVerified: true });
  const session = await api.nativeLogin({ mode: 'identifier', identifier: name, password });
  t.after(async () => {
    try { await api.nativeLogout(session.refreshToken); }
    finally {
      await db.collection('ads').deleteMany({ userId: id });
      await users.deleteOne({ _id: id });
      await client.close();
    }
  });
  const image = await sharp({ create: { width: 960, height: 720, channels: 3, background: '#28597e' } }).jpeg().toBuffer();
  function request(type, suffix = '') {
    const form = new FormData();
    const fields = { title: 'إعلان اختبار محلي ' + name + ' ' + type + suffix, adType: type,
      price: type === 'order' ? '0' : '1000', currency: 'YER_ADEN',
      categoryId: String(source.categoryId), governorateId: String(source.governorateId), cityId: String(source.cityId) };
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    if (type === 'sell') form.append('images', new Blob([image], { type: 'image/jpeg' }), 'test-listing.jpg');
    return form;
  }
  await assert.rejects(api.createListing(request('sell'), session.accessToken), { status: 403, code: 'PHONE_VERIFICATION_REQUIRED' });
  await users.updateOne({ _id: id }, { $set: { phone } });
  await assert.rejects(api.createListing(request('order'), session.accessToken), { status: 403, code: 'PHONE_VERIFICATION_REQUIRED' });
  const settings = db.collection('systemsettings');
  const original = await settings.findOne({ singletonKey: 'global' });
  assert.ok(original);
  try {
    await settings.updateOne({ _id: original._id }, { $set: { requirePhoneVerificationForAds: false, adReviewMode: 'manual' } });
    const unchecked = await api.createListing(request('order', ' manual'), session.accessToken);
    assert.equal(unchecked.status, 'pending');
  } finally {
    await settings.replaceOne({ _id: original._id }, original);
  }
  await users.updateOne({ _id: id }, { $set: { phone, phoneVerifiedAt: new Date() } });
  const sale = await api.createListing(request('sell'), session.accessToken);
  assert.equal(sale.images.length, 1);
  assert.ok(['pending', 'approved'].includes(sale.status));
  const order = await api.createListing(request('order'), session.accessToken);
  assert.equal(order.images.length, 0);
  assert.equal(order.adType, 'order');
  const listings = await api.ownAds('', session.accessToken);
  assert.ok(listings.some((item) => item.id === sale.id) && listings.some((item) => item.id === order.id));
  const seed = await api.listingEditor(sale.id, session.accessToken);
  assert.equal(seed.form.category, String(source.categoryId));
  const update = new FormData();
  update.append('tagNames', JSON.stringify(['fixture-tag']));
  update.append('lat', '12.8');
  update.append('lng', '45');
  update.append('title', 'تعديل إعلان اختبار ' + name);
  const edited = await api.updateListing(sale.id, update, session.accessToken);
  const details = await api.listingEditor(sale.id, session.accessToken);
  assert.equal(details.form.tagNames, 'fixture-tag');
  assert.equal(details.form.lat, '12.8');
  assert.equal(details.form.lng, '45');
  assert.equal(edited.title, 'تعديل إعلان اختبار ' + name);
  assert.deepEqual(edited.images, sale.images);
  const removed = await api.removeListingImage(edited.id, edited.images[0], session.accessToken);
  assert.deepEqual(removed.images, []);
});
