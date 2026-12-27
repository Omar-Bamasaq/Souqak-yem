import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const sharp = require('sharp');
const api = createApiClient({ development: true, transport: profile.transport });

test('owner renewal requires the selected plan and receipt and blocks another pending request', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const owner = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const db = await MongoClient.connect(profile.mongo);
  const planId = new ObjectId();
  const plans = db.db().collection('plans');
  const requests = db.db().collection('purchaserequests');
  t.after(async () => {
    try {
      const request = await requests.findOne({ plan: planId });
      await requests.deleteMany({ plan: planId });
      await plans.deleteOne({ _id: planId });
      if (/^receipts\/[a-z\d_-][a-z\d._-]{0,180}\.jpe?g$/i.test(request?.paymentReceipt ?? '')) {
        await rm(new URL('../../backend/uploads/' + request.paymentReceipt, import.meta.url), { force: true });
      }
    } finally { await db.close(); }
  });
  await plans.insertOne({ _id: planId, name: 'باقة تجديد للاختبار', type: 'store', isActive: true,
    price: 1400, durationInDays: 30, currency: 'YER_ADEN' });
  assert.equal((await api.storeRenewalPlans('store')).find((item) => item.id === String(planId))?.price, 1400);
  const form = new FormData();
  form.append('storeType', 'store');
  form.append('planId', String(planId));
  await assert.rejects(api.requestStoreRenewal('store', form, owner.accessToken), (error) => error.status === 400);
  const jpeg = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#427caa' } }).jpeg().toBuffer();
  const withReceipt = new FormData();
  withReceipt.append('storeType', 'store');
  withReceipt.append('planId', String(planId));
  withReceipt.append('paymentReceipt', new Blob([jpeg], { type: 'image/jpeg' }), 'test-proof.jpg');
  await api.requestStoreRenewal('store', withReceipt, owner.accessToken);
  const request = await requests.findOne({ plan: planId });
  assert.equal(request?.price, 1400);
  assert.equal(request?.status, 'Pending');
  assert.equal((await api.ownerStoreProfile('store', owner.accessToken)).renewalPending, true);
  await assert.rejects(api.requestStoreRenewal('store', form, owner.accessToken), (error) => error.status === 409);
  assert.equal(await requests.countDocuments({ plan: planId }), 1);
});
