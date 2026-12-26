import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('seller verification retries return one private request and subscriptions stay account scoped', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const seller = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const other = (await api.nativeLogin({ identifier: 'Nat-Family', mode: 'identifier', password })).accessToken;
  const user = new ObjectId((await api.nativeMe(seller)).id);
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const requests = db.collection('verificationrequests');
  const users = db.collection('users');
  const original = await users.findOne({ _id: user });
  const marker = String(new ObjectId());
  const purchase = new ObjectId();
  const selector = { user, idNumber: marker };
  t.after(async () => {
    try {
      for (const row of await requests.find(selector).toArray()) {
        if (/^ids\/[\w.-]+$/.test(row.idFrontImage ?? '')) await rm(new URL(`../.expo/nat-003/server/uploads/${row.idFrontImage}`, import.meta.url), { force: true });
      }
      await requests.deleteMany(selector);
      await db.collection('purchaserequests').deleteOne({ _id: purchase });
      await users.updateOne({ _id: user }, { $set: { role: original.role } });
    } finally { await mongo.close(); }
  });
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const form = () => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ fullName: 'Isolated Fixture', dateOfBirth: '1990-01-01', country: 'Yemen', phone: '777000123', idNumber: marker, idempotencyKey: `native-${marker}` })) data.set(key, value);
    data.set('idFrontImage', new Blob([image], { type: 'image/jpeg' }), 'fixture.jpg');
    return data;
  };
  const [first, duplicate] = await Promise.all([api.submitSellerVerification(form(), seller), api.submitSellerVerification(form(), seller)]);
  assert.equal(first._id, duplicate._id);
  assert.equal(first.status, 'pending');
  assert.equal(await requests.countDocuments(selector), 1);
  const listed = (await api.sellerVerification(seller)).find((row) => row._id === first._id);
  assert.ok(listed && !Object.hasOwn(listed, 'idFrontImage') && !Object.hasOwn(listed, 'idNumber'));
  assert.ok(!(await api.sellerVerification(other)).some((row) => row._id === first._id));
  await db.collection('purchaserequests').insertOne({ _id: purchase, user, status: 'Pending', planSnapshot: { type: 'verification', name: 'Fixture' }, paymentReceipt: 'receipts/private.pdf' });
  const subscription = (await api.subscriptions(seller)).find((row) => row._id === String(purchase));
  assert.ok(subscription && !Object.hasOwn(subscription, 'paymentReceipt'));
  assert.ok(!(await api.subscriptions(other)).some((row) => row._id === String(purchase)));
});
