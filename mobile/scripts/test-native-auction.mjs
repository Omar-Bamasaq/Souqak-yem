import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('native auction requires current verification and replays the same bid exactly once', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const bidder = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const who = new ObjectId((await api.nativeMe(bidder.accessToken)).id);
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const users = db.collection('users');
  const original = await users.findOne({ _id: who });
  const auctions = db.collection('auctions');
  const id = new ObjectId();
  t.after(async () => {
    try {
      await auctions.deleteOne({ _id: id });
      await db.collection('auctionbids').deleteMany({ auctionId: id });
      const fields = ['verificationStatus', 'verificationExpiryDate'];
      const values = Object.fromEntries(fields.filter((key) => original[key] !== undefined).map((key) => [key, original[key]]));
      const missing = Object.fromEntries(fields.filter((key) => original[key] === undefined).map((key) => [key, '']));
      await users.updateOne({ _id: who }, { ...(Object.keys(values).length ? { $set: values } : {}),
        ...(Object.keys(missing).length ? { $unset: missing } : {}) });
    } finally { await mongo.close(); }
  });
  const fixture = await auctions.findOne({ nat005Fixture: 0 });
  assert.ok(fixture);
  const { _id, nat005Fixture, ...auction } = fixture;
  await auctions.insertOne({ ...auction, _id: id, status: 'live', startAt: new Date(Date.now() - 60_000),
    endAt: new Date(Date.now() + 3_600_000), bidCount: 0, bidSequence: 0 });
  const key = `native-fixture-${id}`;
  await users.updateOne({ _id: who }, { $set: { verificationStatus: 'pending' } });
  await assert.rejects(api.placeAuctionBid(String(id), '69000', key, bidder.accessToken),
    (error) => error.code === 'AUCTION_VERIFICATION_REQUIRED');
  await users.updateOne({ _id: who }, { $set: { verificationStatus: 'verified', verificationExpiryDate: new Date(Date.now() + 86_400_000) } });
  await api.placeAuctionBid(String(id), '69000', key, bidder.accessToken);
  await api.placeAuctionBid(String(id), '69000', key, bidder.accessToken);
  const result = await api.auction(String(id));
  assert.equal(result.bidCount, 1);
  assert.equal(result.bids.length, 1);
  assert.equal(result.bids[0].amount, '69000');
});
