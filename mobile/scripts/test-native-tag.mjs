import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('listing tag names resolve to canonical tags with visible paginated ads', async (t) => {
  const db = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const tags = db.db().collection('tags');
  const ads = db.db().collection('ads');
  const tagId = new ObjectId();
  const visibleId = new ObjectId();
  const expiredId = new ObjectId();
  t.after(async () => {
    try {
      await ads.deleteMany({ _id: { $in: [visibleId, expiredId] } });
      await tags.deleteOne({ _id: tagId });
    } finally {
      await db.close();
    }
  });
  const name = `وسم اختبار ${tagId}`;
  const slug = `mobile-${tagId}`;
  await tags.insertOne({ _id: tagId, name, slug, description: 'اختبار معزول' });
  const fixture = await ads.findOne({ nat005Fixture: 0 });
  assert.ok(fixture);
  const { _id, nat005Fixture, ...listing } = fixture;
  const tagged = { ...listing, storeProfileId: null, tags: [tagId], tagNames: [name] };
  await ads.insertMany([
    { ...tagged, _id: visibleId, expiresAt: new Date(Date.now() + 600_000) },
    { ...tagged, _id: expiredId, expiresAt: new Date(Date.now() - 600_000) },
  ]);
  assert.deepEqual((await api.ad(String(visibleId))).tags, [name]);
  assert.equal((await api.tag(name)).slug, slug);
  const page = await api.tagAds(slug, 1);
  assert.deepEqual(page.items.map((item) => item.id), [String(visibleId)]);
  assert.equal(page.pages, 1);
  await assert.rejects(api.tag('../unsafe'));
});
