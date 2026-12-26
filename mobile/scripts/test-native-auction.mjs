import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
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

test('Native creates and edits a vehicle auction and requires private documents before submission', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const seller = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const other = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const ownerId = new ObjectId((await api.nativeMe(seller)).id);
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const users = db.collection('users');
  const categories = db.collection('categories');
  const auctions = db.collection('auctions');
  const owner = await users.findOne({ _id: ownerId });
  const priorCategory = await categories.findOne({ slug: 'cars-for-sale' });
  const categoryId = priorCategory?._id ?? new ObjectId();
  const governorate = await db.collection('governorates').findOne({ slug: 'nat005-aden' });
  const city = await db.collection('cities').findOne({ slug: 'nat005-crater' });
  const fixture = `Fixture ${new ObjectId()}`;
  t.after(async () => {
    try {
      for (const row of await auctions.find({ ownerId, title: { $in: [fixture, `${fixture} edited`] } }).toArray()) {
        for (const document of row.categoryDocuments ?? []) {
          if (/^[\w.-]+$/.test(document.storageKey ?? '')) await rm(new URL(`../.expo/nat-003/server/private_uploads/auction-documents/${document.storageKey}`, import.meta.url), { force: true });
        }
        for (const image of row.images ?? []) {
          if (!/^\/uploads\/[\w.-]+$/.test(image)) continue;
          for (const item of [image, image.replace(/\.[^.]+$/, '.thumb.webp'), image.replace(/\.[^.]+$/, '.med.webp')]) {
            await rm(new URL(`../.expo/nat-003/server${item}`, import.meta.url), { force: true });
          }
        }
        await auctions.deleteOne({ _id: row._id });
      }
      if (priorCategory) await categories.replaceOne({ _id: categoryId }, priorCategory);
      else await categories.deleteOne({ _id: categoryId });
      const keys = ['verificationStatus', 'verificationExpiryDate'];
      const set = Object.fromEntries(keys.filter((key) => owner[key] !== undefined).map((key) => [key, owner[key]]));
      const unset = Object.fromEntries(keys.filter((key) => owner[key] === undefined).map((key) => [key, '']));
      await users.updateOne({ _id: ownerId }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    } finally { await mongo.close(); }
  });
  await users.updateOne({ _id: ownerId }, { $set: { verificationStatus: 'verified', verificationExpiryDate: new Date(Date.now() + 86_400_000) } });
  await categories.updateOne({ _id: categoryId }, { $set: { slug: 'cars-for-sale', name: 'Fixture vehicles', status: 'active' } }, { upsert: true });
  const details = { manufacturer: 'Toyota', model: 'Corolla', year: 2018, vehicleType: 'car', transmission: 'automatic', fuelType: 'petrol', engineCapacityCc: 1800,
    mileageKm: 90000, vehicleCondition: 'Used normally', engineCondition: 'Runs normally', transmissionCondition: 'Shifts normally', bodyCondition: 'No damage',
    registrationStatus: 'valid', hasAccidentHistory: false, hasKnownDamage: false, hasMajorRepairs: false, inspectionLocation: 'Aden' };
  const rules = await api.auctionCategoryRequirements(String(categoryId));
  const labels = rules.requiredImageLabels;
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  function form(title, images) {
    const data = new FormData();
    for (const [key, value] of Object.entries({ title, description: 'Fixture car description', itemCondition: 'used', defectsNotes: 'None', deliveryMethod: 'pickup',
      deliveryDetails: 'Fixture pickup', categoryId, governorateId: governorate._id, cityId: city._id, currency: 'USD', startingPrice: 100, minimumIncrement: 10,
      durationDays: 1, categoryDetails: JSON.stringify(details), imageLabels: JSON.stringify(images ? labels : []) })) data.set(key, String(value));
    if (images) for (const tag of labels) data.append('images', new Blob([image], { type: 'image/jpeg' }), `${tag}.jpg`);
    return data;
  }
  const created = await api.saveAuction('', form(fixture, true), seller);
  assert.equal(created.reviewStatus, 'draft');
  await assert.rejects(api.ownAuction(created.id, other), { status: 404 });
  assert.equal((await api.saveAuction(created.id, form(`${fixture} edited`, false), seller)).title, `${fixture} edited`);
  await assert.rejects(api.submitAuction(created.id, seller), { code: 'AUCTION_DOCUMENT_REQUIRED' });
  for (const { key } of rules.documentTypes) {
    const document = new FormData();
    document.set('type', key);
    document.set('document', new Blob([image], { type: 'image/jpeg' }), `${key}.jpg`);
    const result = await api.uploadAuctionDocument(created.id, document, seller);
    assert.ok(result.categoryDocuments.items.some((row) => row.type === key && !row.storageKey));
  }
  assert.equal((await api.submitAuction(created.id, seller)).reviewStatus, 'pending');
  await assert.rejects(api.submitAuction(created.id, seller), { status: 409 });
});
