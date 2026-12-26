import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('admin inbox only lists and updates messages addressed to the current account', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const recipient = new ObjectId((await api.nativeMe(owner.accessToken)).id);
  const member = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const messages = mongo.db().collection('adminmessages');
  const id = new ObjectId();
  t.after(async () => { try { await messages.deleteOne({ _id: id }); } finally { await mongo.close(); } });
  await messages.insertOne({ _id: id, title: 'رسالة معزولة', content: 'اختبار الرسائل الخاصة', targetType: 'specific',
    recipients: [recipient], readBy: [], createdAt: new Date() });
  assert.ok((await api.adminInbox(owner.accessToken)).some((item) => item.id === String(id) && !item.read));
  assert.ok(!(await api.adminInbox(member.accessToken)).some((item) => item.id === String(id)));
  await assert.rejects(api.readAdminMessage(String(id), member.accessToken), (error) => error.status === 404);
  await api.readAdminMessage(String(id), owner.accessToken);
  assert.ok((await api.adminInbox(owner.accessToken)).some((item) => item.id === String(id) && item.read));
  assert.deepEqual((await messages.findOne({ _id: id })).readBy, [recipient]);
});
