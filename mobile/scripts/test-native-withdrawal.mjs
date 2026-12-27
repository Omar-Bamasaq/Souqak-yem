import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const origin = profile.origin;
const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('wallet withdrawal is atomic, replayable and serialized against available funds', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const member = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const user = new ObjectId((await api.nativeMe(member)).id);
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const wallets = db.collection('wallets');
  const withdrawals = db.collection('withdrawals');
  const transactions = db.collection('transactions');
  const orders = db.collection('orders');
  const sampleOrder = new ObjectId();
  const originalWallet = await wallets.findOne({ user });
  const marker = `withdrawal-fixture-${new ObjectId()}`;
  const bankFilter = { user, 'bankDetails.bankName': marker };
  const ledgerFilter = { user, description: { $regex: marker } };
  await withdrawals.updateOne({ _id: new ObjectId() }, { $set: { fixtureInit: marker } }, { upsert: true });
  const collection = await db.listCollections({ name: 'withdrawals' }).next();
  const originalValidator = collection.options.validator ?? {};
  const originalLevel = collection.options.validationLevel ?? 'strict';
  const originalAction = collection.options.validationAction ?? 'error';
  const restoreValidator = () => db.command({ collMod: 'withdrawals', validator: originalValidator,
    validationLevel: originalLevel, validationAction: originalAction });
  t.after(async () => {
    try {
      await restoreValidator();
      await transactions.deleteMany(ledgerFilter);
      await orders.deleteOne({ _id: sampleOrder });
      await withdrawals.deleteMany({ $or: [bankFilter, { fixtureInit: marker }] });
      if (originalWallet) await wallets.replaceOne({ user }, originalWallet, { upsert: true });
      else await wallets.deleteOne({ user });
    } finally { await mongo.close(); }
  });
  await wallets.updateOne({ user }, { $set: { balances: [{ currency: 'USD', availableBalance: 30, pendingBalance: 4 }] } }, { upsert: true });
  const initialStatistics = await api.accountStatistics(member);
  const otherStatistics = await api.accountStatistics(owner);
  await orders.insertOne({ _id: sampleOrder, seller: user, buyer: new ObjectId(), status: 'COMPLETED', sellerAmount: 19, currency: 'SAR' });
  const statistics = await api.accountStatistics(member);
  assert.equal(statistics.wallet.pendingBalance, 4);
  assert.equal((await wallets.findOne({ user })).balances[0].pendingBalance, 4);
  assert.equal(statistics.currencyTotals.find((item) => item.currency === 'SAR').revenue,
    (initialStatistics.currencyTotals.find((item) => item.currency === 'SAR')?.revenue ?? 0) + 19);
  assert.deepEqual(await api.accountStatistics(owner), otherStatistics);
  const balance = async () => (await wallets.findOne({ user })).balances[0].availableBalance;
  const form = (amount, key, accountName = 'Fixture') => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ amount, currency: 'USD', receiptType: 'bank_account', bankName: marker,
      accountName, accountNumber: 'fixture', accountCurrency: 'USD', phoneNumber: 'N/A', ...(key ? { idempotencyKey: key } : {}) })) data.set(name, String(value));
    return data;
  };
  await assert.rejects(api.withdraw(form(6), member), { status: 400 });
  assert.equal(await balance(), 30);
  await db.command({ collMod: 'withdrawals', validator: { 'bankDetails.accountName': { $ne: 'Force rollback' } }, validationLevel: 'strict', validationAction: 'error' });
  const rollbackKey = `${marker}-rollback`;
  await assert.rejects(api.withdraw(form(6, rollbackKey, 'Force rollback'), member), { status: 500 });
  assert.equal(await balance(), 30);
  assert.equal(await withdrawals.countDocuments(bankFilter), 0);
  assert.equal(await transactions.countDocuments(ledgerFilter), 0);
  await assert.rejects(api.withdrawalResult(rollbackKey, member), { status: 404 });
  await restoreValidator();

  const key = `${marker}-same`;
  const [first, retry] = await Promise.all([api.withdraw(form(9, key), member), api.withdraw(form(9, key), member)]);
  assert.equal(first._id, retry._id);
  assert.equal(await balance(), 21);
  assert.equal(await transactions.countDocuments({ ...ledgerFilter, withdrawalId: new ObjectId(first._id) }), 1);
  assert.equal((await api.withdrawalResult(key, member))._id, first._id);
  await assert.rejects(api.withdrawalResult(key, owner), { status: 404 });
  await assert.rejects(api.withdraw(form(10, key), member), { status: 409 });
  assert.equal(await balance(), 21);

  const concurrent = await Promise.allSettled([api.withdraw(form(13, `${marker}-one`), member), api.withdraw(form(14, `${marker}-two`), member)]);
  const accepted = concurrent.find((entry) => entry.status === 'fulfilled');
  const rejected = concurrent.find((entry) => entry.status === 'rejected');
  assert.ok(accepted && rejected);
  assert.equal(rejected.reason.status, 400);
  assert.equal(await balance(), 21 - accepted.value.amount);
  assert.equal(await withdrawals.countDocuments(bankFilter), 2);
  assert.equal(await transactions.countDocuments(ledgerFilter), 2);
  assert.equal((await api.withdraw(form(9, key), member))._id, first._id);
  assert.ok((await api.withdrawals(member)).some(({ _id }) => _id === first._id));
  assert.ok(!(await api.withdrawals(owner)).some(({ _id }) => _id === first._id));

  const csrf = 'synthetic-withdrawal-csrf-fixture';
  const csrfHeaders = { Cookie: `csrfToken=${csrf}`, 'X-CSRF-Token': csrf };
  const login = await fetch(`${origin}/api/auth/phone-login`, { method: 'POST', headers: { ...csrfHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'Nat-Member', password }) });
  assert.equal(login.status, 200);
  const access = login.headers.getSetCookie().map((item) => item.split(';')[0]).find((item) => item.startsWith('accessToken='));
  const webHeaders = { ...csrfHeaders, Cookie: `${csrfHeaders.Cookie}; ${access}` };
  const webSubmit = (value, requestKey) => fetch(`${origin}/api/wallets/withdraw`, { method: 'POST', headers: webHeaders,
    body: form(value, requestKey) });
  const initialWebBalance = await balance();
  const webKey = `${marker}-web`;
  const web = await webSubmit(2, webKey);
  assert.equal(web.status, 201);
  const webResult = await web.json();
  const webRetry = await webSubmit(2, webKey);
  assert.equal(webRetry.status, 200);
  assert.equal((await webRetry.json())._id, webResult._id);
  assert.equal((await webSubmit(3)).status, 201);
  assert.equal((await webSubmit(3)).status, 400);
  assert.equal(await balance(), initialWebBalance - 5);
});
