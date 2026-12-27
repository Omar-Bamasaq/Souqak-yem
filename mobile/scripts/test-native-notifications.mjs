import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('notification reads and mutations stay scoped to the authenticated user', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const owner = await api.nativeLogin({ mode: 'identifier', identifier: 'Nat-Member', password });
  const other = await api.nativeLogin({ mode: 'email', identifier: 'nat004a-owner@example.invalid', password });
  t.after(async () => { await api.nativeLogout(owner.refreshToken); await api.nativeLogout(other.refreshToken); });
  const user = await api.nativeMe(owner.accessToken);
  const db = await MongoClient.connect(profile.mongo);
  const collection = db.db().collection('notifications');
  const id = new ObjectId();
  t.after(async () => { await collection.deleteOne({ _id: id }); await db.close(); });
  const before = await api.notificationUnreadCount(owner.accessToken);
  await collection.insertOne({ _id: id, userId: new ObjectId(user.id), type: 'system',
    title: 'إشعار اختبار', body: 'بيانات اختبار محلية', createdAt: new Date(), isRead: false });

  const value = String(id);
  assert.equal(await api.notificationUnreadCount(owner.accessToken), before + 1);
  assert.equal((await api.notifications(1, owner.accessToken)).items.find((item) => item.id === value)?.read, false);
  assert.ok(!(await api.notifications(1, other.accessToken)).items.some((item) => item.id === value));
  await assert.rejects(api.notificationAction('read', value, other.accessToken), { status: 404 });
  await assert.rejects(api.notificationAction('delete', value, other.accessToken), { status: 404 });
  await api.notificationAction('read', value, owner.accessToken);
  assert.equal(await api.notificationUnreadCount(owner.accessToken), before);
  await api.notificationAction('delete', value, owner.accessToken);
  assert.equal(await collection.findOne({ _id: id }), null);
});
