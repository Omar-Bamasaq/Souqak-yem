import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('promotion requests use the owner’s draft and server price and survive concurrent retries', async (t) => {
  const { password, access } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const other = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const user = new ObjectId((await api.nativeMe(owner)).id);
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const ad = new ObjectId();
  const plan = new ObjectId();
  const admin = new ObjectId();
  const drafts = db.collection('draftactions');
  const purchases = db.collection('purchaserequests');
  const settings = db.collection('systemsettings');
  const users = db.collection('users');
  const originalSettings = await settings.findOne({});
  const originalUser = await users.findOne({ _id: user });
  t.after(async () => {
    try {
      for (const { paymentReceipt } of await purchases.find({ plan }).toArray()) {
        if (/^receipts\/[\w.-]+$/.test(paymentReceipt ?? '')) await rm(new URL(`server/uploads/${paymentReceipt}`, profile.local), { force: true });
      }
      await purchases.deleteMany({ plan });
      await drafts.deleteMany({ planId: plan });
      await db.collection('plans').deleteOne({ _id: plan });
      await db.collection('ads').deleteOne({ _id: ad });
      await db.collection('users').deleteOne({ _id: admin });
      await settings.replaceOne({ _id: originalSettings._id }, originalSettings);
      const keys = ['hasUsedWelcomePromotion', 'welcomePromotionUsedAt'];
      const set = Object.fromEntries(keys.filter((key) => originalUser[key] !== undefined).map((key) => [key, originalUser[key]]));
      const unset = Object.fromEntries(keys.filter((key) => originalUser[key] === undefined).map((key) => [key, '']));
      await users.updateOne({ _id: user }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    } finally { await mongo.close(); }
  });
  await db.collection('users').insertOne({ _id: admin, email: `${admin}@example.invalid`, name: 'Isolated promotion administrator', role: 'admin' });
  const { default: model } = await import('../../backend/src/models/PurchaseRequest.js');
  await purchases.createIndexes(model.schema.indexes().map(([key, { _autoIndex, ...options }]) => ({ key, ...options })));
  const originalDraft = await drafts.findOne({ userId: user, type: 'featured_ad_upgrade', status: 'incomplete' });
  if (originalDraft) throw new Error('The isolated promotion fixture already has an incomplete draft.');
  await db.collection('plans').insertOne({ _id: plan, type: 'featured', name: 'Native promotion fixture', price: 10, currency: 'USD', durationInDays: 2,
    adServiceType: 'placement', adPositions: ['home'], socialPromotionPrice: 2, isActive: true });
  await db.collection('ads').insertOne({ _id: ad, userId: user, title: 'Promotion fixture', status: 'approved', images: ['/uploads/fixture.jpg'], isDeleted: false });
  assert.equal((await api.promotionPlans()).find(({ _id }) => _id === String(plan))?.finalPrice, 10);
  const target = { adId: String(ad), planId: String(plan) };
  await assert.rejects(api.savePromotionDraft(target, other), { status: 409 });
  const draft = await api.savePromotionDraft(target, owner);
  assert.ok((await api.promotionDrafts(owner)).some(({ _id }) => _id === draft._id));
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const form = (social) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ draftActionId: draft._id, planId: String(plan), productId: String(ad), socialPromotionRequested: String(social), price: '0' })) data.append(key, value);
    data.append('paymentReceipt', new Blob([image], { type: 'image/jpeg' }), 'proof.jpg');
    return data;
  };
  await assert.rejects(api.submitPromotion(form(true), other), (error) => [403, 404, 409].includes(error.status));
  const [first, repeated] = await Promise.all([api.submitPromotion(form(true), owner), api.submitPromotion(form(true), owner)]);
  assert.equal(first._id, repeated._id);
  assert.equal(first.price, 12);
  assert.equal(first.status, 'Pending');
  assert.equal(first.campaign.isActive, false);
  assert.equal(await purchases.countDocuments({ plan }), 1);
  await assert.rejects(api.submitPromotion(form(false), owner), { status: 409 });
  assert.ok((await api.promotionRequests(owner)).some(({ _id }) => _id === first._id));
  assert.ok(!(await api.promotionRequests(other)).some(({ _id }) => _id === first._id));
  assert.ok(!(await api.promotionDrafts(owner)).some(({ _id }) => _id === draft._id));
  const csrf = 'isolated-promotion-csrf-fixture';
  const approve = (actor) => fetch(`${profile.origin}/api/purchase-requests/${first._id}/approve`, { method: 'PATCH', headers: {
    Authorization: `Bearer ${require('jsonwebtoken').sign({ id: String(actor) }, access, { algorithm: 'HS256', expiresIn: '5m' })}`,
    Cookie: `csrfToken=${csrf}`, 'X-CSRF-Token': csrf,
  } });
  assert.equal((await approve(user)).status, 403);
  assert.equal((await approve(admin)).status, 200);
  const approved = (await api.promotionRequests(owner)).find(({ _id }) => _id === first._id);
  assert.equal(approved.status, 'Approved');
  assert.equal(approved.campaign.isActive, true);
  assert.deepEqual(approved.campaign.positions, ['home']);
  assert.equal(approved.campaign.socialPromotionStatus, 'pending');
  const unused = await api.savePromotionDraft(target, owner);
  await assert.rejects(api.discardPromotionDraft(unused._id, other), { status: 404 });
  await api.discardPromotionDraft(unused._id, owner);
  assert.ok(!(await api.promotionDrafts(owner)).some(({ _id }) => _id === unused._id));
  await settings.updateOne({ _id: originalSettings._id }, { $set: { 'welcomePromotion.enabled': false } });
  assert.equal((await api.welcomePromotion(owner)).eligible, false);
  await settings.updateOne({ _id: originalSettings._id }, { $set: { 'welcomePromotion.enabled': true, 'welcomePromotion.usedCount': 0,
    'welcomePromotion.maxBeneficiaries': 1, 'welcomePromotion.durationHours': 6, 'welcomePromotion.endDate': new Date(Date.now() + 86_400_000) } });
  await users.updateOne({ _id: user }, { $set: { hasUsedWelcomePromotion: false } });
  assert.equal((await api.welcomePromotion(owner)).eligible, true);
  await assert.rejects(api.activateWelcomePromotion(String(ad), other), { status: 404 });
  const trials = await Promise.allSettled([api.activateWelcomePromotion(String(ad), owner), api.activateWelcomePromotion(String(ad), owner)]);
  assert.equal(trials.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.equal((await settings.findOne({ _id: originalSettings._id })).welcomePromotion.usedCount, 1);
  assert.equal((await db.collection('ads').findOne({ _id: ad })).isWelcomePromoted, true);
  assert.equal((await api.welcomePromotion(owner)).reason, 'already_used');
});
