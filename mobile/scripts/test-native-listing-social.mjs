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
  t.after(async () => {
    try {
      if (commentId) await mongo.db().collection('adcomments').deleteOne({ _id: new ObjectId(commentId) });
    } finally {
      await mongo.close();
    }
  });
  const fixture = await mongo.db().collection('ads').findOne({ nat005Fixture: 0 });
  assert.ok(fixture);
  const adId = String(fixture._id);
  const sellerId = String(fixture.userId);
  assert.ok(Array.isArray((await api.sellerReviews(sellerId)).items));
  await assert.rejects(api.postListingComment(adId, 'تعليق دون جلسة', 'invalid'), (error) => error.status === 401);
  const comment = await api.postListingComment(adId, 'تعليق من اختبار سوقك المعزول', session.accessToken);
  commentId = comment.id;
  const page = await api.listingComments(adId, 1);
  assert.equal(page.page, 1);
  assert.ok(page.items.some((item) => item.id === comment.id && item.text === comment.text));
});
