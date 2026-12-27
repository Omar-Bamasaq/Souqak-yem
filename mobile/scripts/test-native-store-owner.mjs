import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const sharp = require('sharp');

test('store owner reads are scoped to the authenticated owner and selected activity type', async () => {
  const owner = await api.nativeLogin({ mode: 'email', identifier: 'nat004a-owner@example.invalid', password });
  const guest = await api.nativeLogin({ mode: 'identifier', identifier: 'Nat-Member', password });
  for (const type of ['store', 'family-production']) {
    assert.equal((await api.ownerStoreProfile(type, owner.accessToken)).slug, 'nat004a-owner-' + type);
    const overview = await api.ownerStoreOverview(type, owner.accessToken);
    const products = await api.ownerStoreProducts(type, 1, '', '', owner.accessToken);
    assert.ok(overview.available <= overview.products);
    assert.equal(products.page, 1);
    assert.equal(await api.ownerStoreProfile(type, guest.accessToken), null);
    await assert.rejects(api.ownerStoreProducts(type, 1, '', '', guest.accessToken), (error) => error.status === 404);
  }
  await assert.rejects(api.ownerStoreOverview('store', 'invalid'), (error) => error.status === 401);
});

test('native product quick edit preserves ownership and checks the prior server version', async (t) => {
  const owner = await api.nativeLogin({ mode: 'email', identifier: 'nat004a-owner@example.invalid', password });
  const member = await api.nativeLogin({ mode: 'identifier', identifier: 'Nat-Member', password });
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const ads = db.collection('ads');
  const stores = db.collection('storeprofiles');
  const subscriptions = db.collection('storesubscriptions');
  const users = db.collection('users');
  const id = new ObjectId();
  let originalStore;
  let originalSubscription;
  let originalUser;
  let createdProduct;
  t.after(async () => {
    try {
      await ads.deleteOne({ _id: id });
      if (createdProduct) await ads.deleteOne({ _id: new ObjectId(createdProduct) });
      if (originalStore) await stores.updateOne({ _id: originalStore._id }, originalStore.selectedCategories === undefined
        ? { $unset: { selectedCategories: '' } } : { $set: { selectedCategories: originalStore.selectedCategories } });
      if (originalSubscription) await subscriptions.updateOne({ _id: originalSubscription._id },
        { $set: { planId: originalSubscription.planId } });
      if (originalUser) await users.updateOne({ _id: originalUser._id }, originalUser.phoneVerifiedAt === undefined
        ? { $set: { role: originalUser.role }, $unset: { phoneVerifiedAt: '' } }
        : { $set: { role: originalUser.role, phoneVerifiedAt: originalUser.phoneVerifiedAt } });
    } finally { await mongo.close(); }
  });
  const store = await stores.findOne({ slug: 'nat004a-owner-store' });
  const fixture = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(store && fixture);
  originalStore = store;
  await stores.updateOne({ _id: store._id }, { $set: { selectedCategories: [fixture.categoryId] } });
  const { _id, nat005Fixture, ...listing } = fixture;
  const updatedAt = new Date(Date.now() - 10_000);
  await ads.insertOne({ ...listing, _id: id, storeProfileId: store._id, userId: store.userId,
    title: 'منتج اختبار التعديل السريع', updatedAt, isAvailable: true });
  const changes = { ownerStoreType: 'store', expectedProductUpdate: updatedAt.toISOString(), isAvailable: false };
  await assert.rejects(api.updateOwnerProduct(String(id), changes, member.accessToken));
  await assert.rejects(api.updateOwnerProduct(String(id), { ...changes, ownerStoreType: 'family-production' }, owner.accessToken),
    (error) => error.status === 404);
  const result = await api.updateOwnerProduct(String(id), changes, owner.accessToken);
  assert.equal(result.available, false);
  await assert.rejects(api.updateOwnerProduct(String(id), { ...changes, isAvailable: true }, owner.accessToken),
    (error) => error.status === 409);
  assert.equal((await ads.findOne({ _id: id })).isAvailable, false);
  originalSubscription = await subscriptions.findOne({ storeId: store._id });
  const plan = await db.collection('plans').findOne({ name: 'Nat005 Store Features' });
  assert.ok(originalSubscription && plan);
  await subscriptions.updateOne({ _id: originalSubscription._id }, { $set: { planId: plan._id } });
  const before = await ads.findOne({ _id: id });
  await api.updateOwnerProduct(String(id), { ownerStoreType: 'store', expectedProductUpdate: before.updatedAt.toISOString(),
    inventoryEnabled: true, stockQuantity: 0, discountEnabled: true, discountType: 'percentage', discountValue: 10 }, owner.accessToken);
  const after = await ads.findOne({ _id: id });
  assert.equal(after.stockQuantity, 0);
  assert.equal(after.discountValue, 10);
  const editable = await api.storeProductEditor('store', String(id), owner.accessToken);
  assert.equal(editable.form.stock, '0');
  assert.equal(editable.form.discountValue, '10');
  await assert.rejects(api.storeProductEditor('store', String(id), member.accessToken), (error) => error.status === 404);
  const payload = new FormData();
  payload.set('title', 'منتج اختبار بعد التحرير الكامل');
  payload.set('description', 'وصف مختبر من مسار Native');
  payload.set('categoryId', String(fixture.categoryId));
  payload.set('ownerStoreType', 'store');
  payload.set('expectedProductUpdate', editable.updatedAt);
  const changed = await api.updateStoreProduct('store', String(id), payload, owner.accessToken);
  assert.equal(changed.form.title, 'منتج اختبار بعد التحرير الكامل');
  await assert.rejects(api.updateStoreProduct('store', String(id), payload, owner.accessToken), (error) => error.status === 409);
  await assert.rejects(api.archiveOwnerProduct(String(id), 'store', owner.accessToken), (error) => error.status === 403);
  originalUser = await users.findOne({ _id: store.userId });
  assert.ok(originalUser);
  await users.updateOne({ _id: store.userId }, { $set: { role: 'seller', phoneVerifiedAt: new Date() } });
  const creation = new FormData();
  for (const [key, value] of Object.entries({ title: 'منتج متجر من نموذج Native', storeProduct: 'true', adType: 'sell',
    storeType: 'store', currency: 'YER_ADEN', categoryId: String(fixture.categoryId), price: '2000', isAvailable: 'true' })) {
    creation.set(key, value);
  }
  const pixels = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#573fa1' } }).jpeg().toBuffer();
  creation.set('images', new Blob([pixels], { type: 'image/jpeg' }), 'test-product.jpg');
  const added = await api.createListing(creation, owner.accessToken);
  createdProduct = added.id;
  const created = await ads.findOne({ _id: new ObjectId(added.id) });
  assert.equal(String(created.storeProfileId), String(store._id));
  assert.equal(added.images.length, 1);
  await assert.rejects(api.archiveOwnerProduct(String(id), 'family-production', owner.accessToken), (error) => error.status === 404);
  await api.archiveOwnerProduct(String(id), 'store', owner.accessToken);
  assert.equal((await ads.findOne({ _id: id })).isArchived, true);
});
