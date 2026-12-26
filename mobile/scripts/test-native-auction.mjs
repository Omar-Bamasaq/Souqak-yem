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

test('auction participants can cancel an eligible draft and settle or report a completed auction', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const seller = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const winner = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const outsider = (await api.nativeLogin({ identifier: 'Nat-Family', mode: 'identifier', password })).accessToken;
  const ownerId = new ObjectId((await api.nativeMe(seller)).id);
  const winnerId = new ObjectId((await api.nativeMe(winner)).id);
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const auctions = mongo.db().collection('auctions');
  const ids = Array.from({ length: 3 }, () => new ObjectId());
  t.after(async () => {
    try { await auctions.deleteMany({ _id: { $in: ids } }); }
    finally { await mongo.close(); }
  });
  const fixture = await auctions.findOne({ nat005Fixture: 0 });
  const { _id, nat005Fixture, ...auction } = fixture;
  const ended = { ...auction, ownerId, winnerId, status: 'ended', saleStatus: 'awaiting_confirmation',
    sellerConfirmedAt: null, winnerConfirmedAt: null, createdAt: new Date() };
  await auctions.insertMany([{ ...ended, _id: ids[0], status: 'draft', winnerId: null }, { ...ended, _id: ids[1] }, { ...ended, _id: ids[2] }]);
  const [draft, sale, reported] = ids.map(String);
  assert.ok((await api.ownAuctions(1, seller)).items.some(({ id }) => id === draft));
  assert.ok((await api.ownAuctions(1, winner)).items.some(({ id, participantRole }) => id === sale && participantRole === 'winner'));
  assert.ok(!(await api.ownAuctions(1, outsider)).items.some(({ id }) => id === sale));
  await assert.rejects(api.actOnAuction(draft, 'cancel', '', outsider), { status: 409 });
  assert.equal((await api.actOnAuction(draft, 'cancel', '', seller)).status, 'cancelled');
  await assert.rejects(api.actOnAuction(sale, 'confirm', '', outsider), { status: 409 });
  await Promise.all([api.actOnAuction(sale, 'confirm', '', seller), api.actOnAuction(sale, 'confirm', '', winner)]);
  assert.equal((await auctions.findOne({ _id: ids[1] })).saleStatus, 'completed');
  assert.equal((await api.actOnAuction(reported, 'report', 'Fixture dispute', winner)).saleStatus, 'disputed');
  await assert.rejects(api.actOnAuction(reported, 'confirm', '', seller), { status: 409 });
});
