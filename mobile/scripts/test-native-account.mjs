import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const local = profile.local;
const { password } = JSON.parse(readFileSync(new URL('auth-local.json', local)));
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient } = require('mongoose').mongo;
const bcrypt = require('bcryptjs');
const csrf = 'synthetic-lifecycle-csrf';
const call = (path, body, token, web = false, method = body ? 'POST' : 'GET') =>
  fetch((profile.origin + '/api/') + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(web ? { Cookie: 'csrfToken=' + csrf, 'X-CSRF-Token': csrf } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
const native = (path, body, token) => call('auth/native/' + path, body, token);
const login = (identifier, secret, mode = 'identifier') => native('login', { identifier, password: secret, mode });
const check = async (response, expected) => {
  assert.equal(response.status, expected);
  return response.status === 204 ? undefined : response.json();
};

test('account lifecycle on isolated Express and MongoDB', async (t) => {
  const mongo = new MongoClient(profile.mongo);
  await mongo.connect();
  t.after(() => mongo.close());
  const db = mongo.db();
  const users = db.collection('users');
  const suffix = randomBytes(4).readUInt32BE() % 10_000_000;
  const phone = '77' + String(suffix).padStart(7, '0');
  const name = 'Nat-Life-' + suffix;
  const adminEmail = 'nat004b-admin@example.invalid';
  const email = 'nat004b-mail-' + suffix + '@example.invalid';
  const original = 'Old-' + randomBytes(7).toString('hex');
  const newer = 'New-' + randomBytes(7).toString('hex');
  const newest = 'New-' + randomBytes(7).toString('hex');
  const hash = await bcrypt.hash(password, 10);
  await users.updateOne({ email: adminEmail }, { $setOnInsert: {
    name: 'Nat-Life-Admin', role: 'admin', password: hash, isEmailVerified: true,
  } }, { upsert: true });
  const admin = await users.findOne({ email: adminEmail });
  await users.insertOne({ email, name: 'Nat-Mail-' + suffix, role: 'user', password: hash,
    managedAccount: { createdByAdmin: admin._id }, isEmailVerified: true });
  const adminLogin = await check(await call('auth/login', { email: adminEmail, password }, undefined, true), 200);
  const adminToken = adminLogin.token;
  assert.ok(adminToken);
  let account, token, oldRefresh;

  await t.test('concurrent normalized registration, uniqueness, login, and browser boundary', async () => {
    const form = { name, phone, password: original, confirmation: original, acceptedPolicies: true };
    const results = await Promise.all([native('register', form), native('register', form)]);
    assert.equal(results.filter((response) => response.status === 201).length, 1);
    assert.equal(results.filter((response) => [400, 409].includes(response.status)).length, 1);
    assert.equal((await native('register', { ...form, name: name.toLowerCase(), phone: '78' + phone.slice(2) })).status, 400);
    assert.equal((await native('register', { ...form, name: name + 'X' })).status, 409);
    const signedIn = await check(await login(phone, original), 200);
    token = signedIn.accessToken;
    oldRefresh = signedIn.refreshToken;
    const me = await check(await native('me', null, token), 200);
    assert.equal(me.user.email, null);
    assert.equal(me.user.phoneVerifiedAt, null);
    account = await users.findOne({ name });
    assert.equal(await users.countDocuments({ phone }), 1);
    assert.equal((await call('auth/update-profile', { name }, token, false, 'PATCH')).status, 403);
  });

  await t.test('private phone review, incorrect and expired codes, administrative reissue and verification', async () => {
    const response = await check(await native('phone-verification/request', {}, token), 201);
    const id = response.request.id;
    const approved = await check(await call('phone-verification/admin/' + id + '/approve', {}, adminToken, true, 'PATCH'), 200);
    const wrong = approved.code === '111111' ? '222222' : '111111';
    assert.equal((await native('phone-verification/verify', { code: wrong }, token)).status, 400);
    await db.collection('phoneverificationrequests').updateOne({ user: account._id }, { $set: {
      codeExpiresAt: new Date(Date.now() - 1000),
      'codeIssueHistory.0.issuedAt': new Date(Date.now() - 120_000),
    } });
    assert.equal((await native('phone-verification/verify', { code: approved.code }, token)).status, 400);
    const replacement = await check(await native('phone-verification/request', {}, token), 201);
    const reissued = await check(await call('phone-verification/admin/' + replacement.request.id + '/approve', {}, adminToken, true, 'PATCH'), 200);
    const successes = await Promise.all([native('phone-verification/verify', { code: reissued.code }, token),
      native('phone-verification/verify', { code: reissued.code }, token)]);
    assert.deepEqual(successes.map((r) => r.status).sort(), [200, 400]);
    assert.ok((await check(await native('phone-verification', null, token), 200)).phoneVerifiedAt);
    await check(await native('profile', { name: name + 'P', phone: '78' + phone.slice(2) }, token), 200);
    assert.equal((await check(await native('me', null, token), 200)).user.phoneVerifiedAt, null);
    assert.equal((await native('phone-verification')).status, 401);
  });

  await t.test('personal recovery is generic and admin approval requires a scoped password change', async () => {
    const credentials = { username: name + 'P', phone: '78' + phone.slice(2) };
    const results = await Promise.all([native('personal-recovery', credentials), native('personal-recovery', credentials),
      native('personal-recovery', { ...credentials, username: 'NoSuchNatAccount' })]);
    for (const result of results) assert.deepEqual(await check(result, 202), { ok: true });
    const requests = await db.collection('passwordresetrequests').find(credentials).toArray();
    assert.equal(requests.length, 1);
    const reviewed = await check(await call('admin/password-reset-requests/' + requests[0]._id + '/status',
      { status: 'approved' }, adminToken, true, 'PATCH'), 200);
    assert.equal((await native('me', null, token)).status, 401);
    assert.equal((await native('refresh', { refreshToken: oldRefresh })).status, 401);
    const restricted = await check(await login(credentials.username, reviewed.tempPassword), 403);
    assert.deepEqual(restricted, { code: 'PASSWORD_RESET_REQUIRED' });
    await users.updateOne({ _id: account._id }, { $set: { mustResetPassword: false } });
    assert.deepEqual(await check(await login(credentials.username, reviewed.tempPassword), 403), restricted);
    assert.equal((await native('profile', { name, phone }, reviewed.tempPassword)).status, 401);
    const change = { mode: 'identifier', identifier: credentials.username, password: reviewed.tempPassword, newPassword: newer };
    await users.updateOne({ _id: account._id }, { $set: { temporaryPasswordExpiresAt: new Date(0) } });
    assert.equal((await native('required-password', change)).status, 401);
    await users.updateOne({ _id: account._id }, { $set: { temporaryPasswordExpiresAt: new Date(Date.now() + 60_000) } });
    const results2 = await Promise.all([native('required-password', change), native('required-password', change)]);
    assert.equal(results2.filter((r) => r.status === 200).length, 1);
    assert.ok(results2.some((r) => [401, 403, 409].includes(r.status)));
    const signedIn = await check(await login(credentials.username, newer), 200);
    token = signedIn.accessToken;
    await check(await native('change-password', { currentPassword: newer, newPassword: newest }, token), 200);
    assert.equal((await native('refresh', { refreshToken: signedIn.refreshToken })).status, 401);
    token = (await check(await login(credentials.username, newest), 200)).accessToken;
  });

  await t.test('mail stays local, eligible account gets one-use reset and old sessions are revoked', async () => {
    const old = await check(await login(email, password, 'email'), 200);
    for (const target of ['missing@example.invalid', email]) {
      assert.deepEqual(await check(await native('email-recovery', { email: target }), 202), { ok: true });
    }
    let mailbox;
    for (let attempt = 0; attempt < 20; attempt++) {
      try { mailbox = JSON.parse(readFileSync(new URL('test-mail.json', local))); } catch { /* wait for local transport */ }
      if (mailbox?.to?.some((recipient) => recipient.address === email)) break;
      await sleep(100);
    }
    assert.ok(mailbox?.to?.some((recipient) => recipient.address === email));
    const code = mailbox.text;
    assert.match(code, /^\d{6}$/);
    const codes = db.collection('otpcodes');
    const issued = await codes.findOne({ email });
    assert.notEqual(issued.code, code);
    await codes.updateOne({ _id: issued._id }, { $set: { codeExpiresAt: new Date(0) } });
    assert.equal((await native('email-recovery/reset', { email, code, newPassword: newer })).status, 400);
    await codes.updateOne({ _id: issued._id }, { $set: { codeExpiresAt: issued.codeExpiresAt } });
    const attempts = await Promise.all([native('email-recovery/reset', { email, code, newPassword: newer }),
      native('email-recovery/reset', { email, code, newPassword: newer })]);
    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400]);
    assert.equal((await native('email-recovery/reset', { email, code, newPassword: newest })).status, 400);
    assert.equal((await native('refresh', { refreshToken: old.refreshToken })).status, 401);
    await check(await login(email, newer, 'email'), 200);
  });

  await t.test('deletion requires current password and preserves the pending-balance rule', async () => {
    const web = await check(await call('auth/phone-login', { identifier: name + 'P', password: newest }, undefined, true), 200);
    await check(await call('auth/change-password', { currentPassword: newest, newPassword: newer }, web.token, true), 200);
    assert.equal((await native('me', null, token)).status, 401);
    token = (await check(await login(name + 'P', newer), 200)).accessToken;
    const form = { password: newer, confirmation: 'حذف' };
    assert.equal((await native('delete-account', { ...form, password }, token)).status, 400);
    const wallets = db.collection('wallets');
    await wallets.insertOne({ user: account._id, balances: [{ pendingBalance: 1 }] });
    assert.equal((await native('delete-account', form, token)).status, 400);
    await wallets.deleteOne({ user: account._id });
    await check(await native('delete-account', form, token), 200);
    assert.equal((await native('me', null, token)).status, 401);
    assert.equal((await users.findOne({ _id: account._id })).isDeleted, true);
  });
});
