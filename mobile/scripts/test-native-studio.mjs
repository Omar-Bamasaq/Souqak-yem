import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('only the eligible owner can update a studio draft at its current revision', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const member = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const store = await db.collection('storeprofiles').findOne({ slug: 'nat004a-owner-store' });
  const subscription = await db.collection('storesubscriptions').findOne({ storeId: store._id });
  const plan = new ObjectId();
  const designs = db.collection('storedesigns');
  const previous = await designs.findOne({ _id: store._id });
  let release;
  t.after(async () => {
    try {
      if (previous) await designs.replaceOne({ _id: store._id }, previous, { upsert: true });
      else await designs.deleteOne({ _id: store._id });
      if (release) await db.collection('storedesignreleases').deleteOne({ _id: release });
      await db.collection('storesubscriptions').updateOne({ _id: subscription._id }, { $set: { planId: subscription.planId } });
      await db.collection('plans').deleteOne({ _id: plan });
    } finally { await mongo.close(); }
  });
  await db.collection('plans').insertOne({ _id: plan, type: 'store', features: { customization: true, advancedCustomization: true } });
  await db.collection('storesubscriptions').updateOne({ _id: subscription._id }, { $set: { planId: plan } });
  const id = String(store._id);
  await assert.rejects(api.studioDraft(id, member.accessToken), (error) => error.status === 404);
  const initial = await api.studioDraft(id, owner.accessToken);
  initial.draft.sections.push({ id: 'native-test-text', type: 'text', enabled: false, props: { title: 'اختبار' } });
  const saved = await api.saveStudioDraft(id, initial.revision, initial.draft, owner.accessToken);
  assert.equal(saved.revision, initial.revision + 1);
  assert.equal((await api.studioDraft(id, owner.accessToken)).draft.sections.at(-1).enabled, false);
  await assert.rejects(api.saveStudioDraft(id, initial.revision, initial.draft, owner.accessToken), (error) => error.status === 409);
  release = `${id}:native-publish-${saved.revision}`;
  assert.equal(await api.publishStudioDraft(id, saved.revision, owner.accessToken), saved.revision + 1);
  assert.equal(await api.publishStudioDraft(id, saved.revision, owner.accessToken), saved.revision + 1);
  assert.equal(await db.collection('storedesignreleases').countDocuments({ _id: release }), 1);
});
