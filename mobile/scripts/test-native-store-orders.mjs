import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const sharp = require('sharp');

test('owner order list, private receipt and stock restoration stay within the selected activity', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const owner = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const member = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const buyer = await api.nativeMe(member.accessToken);
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const [planId, orderId, productId] = Array.from({ length: 3 }, () => new ObjectId());
  const receipt = `native-order-${orderId}.jpg`;
  const folder = new URL('../../backend/uploads/receipts/', import.meta.url);
  const file = new URL(receipt, folder);
  let original;
  t.after(async () => {
    try {
      await db.collection('orders').deleteOne({ _id: orderId });
      await db.collection('ads').deleteOne({ _id: productId });
      await db.collection('plans').deleteOne({ _id: planId });
      if (original) await db.collection('storesubscriptions').updateOne({ _id: original._id }, { $set: { planId: original.planId } });
      await rm(file, { force: true });
    } finally { await mongo.close(); }
  });
  const store = await db.collection('storeprofiles').findOne({ slug: 'nat004a-owner-store' });
  assert.ok(store);
  original = await db.collection('storesubscriptions').findOne({ storeId: store._id });
  assert.ok(original);
  await db.collection('plans').insertOne({ _id: planId, type: 'store', name: 'Native test orders', features: { orders: true } });
  await db.collection('storesubscriptions').updateOne({ _id: original._id }, { $set: { planId } });
  await db.collection('ads').insertOne({ _id: productId, storeProfileId: store._id, stockQuantity: 3 });
  await mkdir(folder, { recursive: true });
  await writeFile(file, await sharp({ create: { width: 32, height: 32, channels: 3, background: '#4a72e8' } }).jpeg().toBuffer());
  await db.collection('orders').insertOne({ _id: orderId, buyer: new ObjectId(buyer.id), seller: store.userId,
    storeProfileId: store._id, orderType: 'store', status: 'new', currency: 'YER', total: 20, amount: 20, totalAmount: 20,
    createdAt: new Date(), storePaymentDetails: { receiptImage: 'receipts/' + receipt, bankName: 'اختبار' },
    items: [{ productId, title: 'منتج اختبار', quantity: 2, inventoryEnabled: true, price: 10, currency: 'YER', subtotal: 20 }] });
  const id = String(orderId);
  const page = await api.ownerOrders('store', 1, 'new', id.slice(-8), owner.accessToken);
  assert.equal(page.items[0]?.id, id);
  assert.equal((await api.ownerOrder('store', id, owner.accessToken)).items[0].quantity, 2);
  assert.match(await api.ownerOrderReceipt('store', id, owner.accessToken), /^data:image\/jpeg;base64,/);
  await assert.rejects(api.ownerOrderReceipt('store', id, member.accessToken), (error) => error.status === 404);
  await assert.rejects(api.ownerOrder('family-production', id, owner.accessToken));
  await assert.rejects(api.changeOwnerOrderStatus('store', id, 'completed', owner.accessToken), (error) => error.status === 400);
  assert.equal((await api.changeOwnerOrderStatus('store', id, 'processing', owner.accessToken)).status, 'processing');
  assert.equal((await api.changeOwnerOrderStatus('store', id, 'cancelled', owner.accessToken)).status, 'cancelled');
  await assert.rejects(api.changeOwnerOrderStatus('store', id, 'cancelled', owner.accessToken), (error) => error.status === 400);
  assert.equal((await db.collection('ads').findOne({ _id: productId })).stockQuantity, 5);
});
