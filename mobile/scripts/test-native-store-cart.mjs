import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('native store cart uses server quantities and allows recovery when a product expires', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const member = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const token = member.accessToken;
  const buyer = await api.nativeMe(token);
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const ads = db.collection('ads');
  const carts = db.collection('storecarts');
  const subscriptions = db.collection('storesubscriptions');
  const [id, plan] = Array.from({ length: 2 }, () => new ObjectId());
  const owner = new ObjectId(buyer.id);
  let subscription;
  const existing = await carts.findOne({ buyer: owner });
  t.after(async () => {
    try {
      await carts.deleteOne({ buyer: owner });
      if (existing) await carts.insertOne(existing);
      await ads.deleteOne({ _id: id });
      await db.collection('plans').deleteOne({ _id: plan });
      if (subscription) await subscriptions.updateOne({ _id: subscription._id }, { $set: { planId: subscription.planId } });
    } finally { await mongo.close(); }
  });
  await carts.deleteOne({ buyer: owner });
  const fixture = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(fixture?.storeProfileId);
  subscription = await subscriptions.findOne({ storeId: fixture.storeProfileId });
  assert.ok(subscription);
  await db.collection('plans').insertOne({ _id: plan, type: 'store', name: 'Native cart test', features: { cart: true, inventory: true } });
  await subscriptions.updateOne({ _id: subscription._id }, { $set: { planId: plan } });
  const { _id, nat005Fixture, ...product } = fixture;
  await ads.insertOne({ ...product, _id: id, price: 100, stockQuantity: 3, inventoryEnabled: true });
  assert.deepEqual((await api.storeCart(token)).items, []);
  await api.changeStoreCart(String(id), 'add', 1, token);
  await api.changeStoreCart(String(id), 'quantity', 2, token);
  assert.equal((await api.storeCart(token)).total, 200);
  await assert.rejects(api.changeStoreCart(String(id), 'quantity', 4, token), (error) => error.status === 409);
  await ads.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });
  assert.equal((await api.storeCart(token)).items[0].unavailable, true);
  await api.changeStoreCart(String(id), 'remove', 0, token);
  assert.deepEqual((await api.storeCart(token)).items, []);
});
