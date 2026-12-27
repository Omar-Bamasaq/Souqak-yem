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

test('Native registers stores and family activities with owner-scoped replay', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const token = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const other = (await api.nativeLogin({ identifier: 'Nat-Family', mode: 'identifier', password })).accessToken;
  const user = new ObjectId((await api.nativeMe(token)).id);
  const mongo = await MongoClient.connect(profile.mongo);
  t.after(() => mongo.close());
  const db = mongo.db();
  for (const type of ['store', 'family-production']) {
    await t.test(type, async (scope) => {
      const planId = new ObjectId();
      const slug = `native-${planId}`;
      const draftType = type === 'store' ? 'store_creation' : 'family_production_registration';
      let createdCategory;
      scope.after(async () => {
        await db.collection('purchaserequests').deleteMany({ plan: planId });
        await db.collection('storeprofiles').deleteMany({ userId: user, slug });
        await db.collection('draftactions').deleteMany({ userId: user, planId });
        await db.collection('plans').deleteOne({ _id: planId });
        if (createdCategory) await db.collection('categories').deleteOne({ _id: createdCategory });
      });
      await db.collection('plans').insertOne({ _id: planId, name: 'Fixture', price: 0, durationInDays: 30, type, isActive: true });
      const options = await api.storeRegistrationOptions(type);
      const slugForCategory = options.activities[0].allowedCategorySlugs[0];
      let category = await db.collection('categories').findOne({ slug: slugForCategory });
      if (!category) {
        createdCategory = new ObjectId();
        category = { _id: createdCategory, slug: slugForCategory, name: 'Native fixture category', status: 'active' };
        await db.collection('categories').insertOne(category);
      }
      assert.ok(options.plans.some(({ _id }) => _id === String(planId)));
      const data = { storeName: 'Native fixture', activityKey: options.activities[0].activityKey, customCityName: 'Aden', description: 'Isolated store fixture',
        selectedCategories: [String(category._id)], phones: [{ type: 'mobile', value: '777000123' }], whatsapp: [{ type: 'whatsapp', value: '777000123' }] };
      assert.equal((await api.storeSlugAvailable(slug, type, token)).available, true);
      const draft = await api.saveStoreRegistrationDraft({ type: draftType, planId: String(planId), currentStep: 4, data }, token);
      assert.ok((await api.storeRegistrationDrafts(token)).some(({ _id }) => _id === draft._id));
      const form = () => {
        const body = new FormData();
        for (const [key, value] of Object.entries({ ...data, slug, storeType: type, draftActionId: draft._id, planId, notificationEmail: 'fixture@example.invalid' })) {
          body.set(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
        }
        return body;
      };
      await assert.rejects(api.registerStore(form(), other), (error) => [404, 409].includes(error.status));
      const first = await api.registerStore(form(), token);
      assert.equal(first.store.status, 'pending');
      assert.equal((await api.registerStore(form(), token)).purchaseRequest._id, first.purchaseRequest._id);
      assert.equal(await db.collection('purchaserequests').countDocuments({ plan: planId }), 1);
      assert.equal((await api.ownerStoreProfile(type, token)).slug, slug);
    });
  }
});
