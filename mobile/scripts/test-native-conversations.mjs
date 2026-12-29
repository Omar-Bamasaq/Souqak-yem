import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const origin = profile.origin;
const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const sharp = require('sharp');

function waitForEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for ' + event)), 5000);
    socket.once(event, (payload) => { clearTimeout(timeout); resolve(payload); });
  });
}

test('native listing conversations enforce participant access and reuse the web thread', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const buyer = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  t.after(() => api.nativeLogout(buyer.refreshToken));
  const outsider = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  t.after(() => api.nativeLogout(outsider.refreshToken));
  const { items: [ad] } = await api.ads();
  assert.ok(ad, 'Start the isolated API with market fixtures');
  const id = await api.openConversation(ad.id, buyer.accessToken);
  assert.equal(await api.openConversation(ad.id, buyer.accessToken), id);
  assert.ok((await api.conversations(buyer.accessToken)).some((entry) => entry.id === id));
  await assert.rejects(api.messages(id, outsider.accessToken), { status: 403 });
  await assert.rejects(api.sendMessage(id, 'ممنوع', outsider.accessToken), { status: 403 });
  await assert.rejects(api.markConversationRead(id, outsider.accessToken), { status: 403 });
  const sent = await api.sendMessage(id, 'رسالة من اختبار سوقك المحلي', buyer.accessToken);
  assert.equal(sent.text, 'رسالة من اختبار سوقك المحلي');
  assert.ok((await api.messages(id, buyer.accessToken)).some((message) => message.id === sent.id));
  await api.markConversationRead(id, buyer.accessToken);
  const image = await sharp({ create: { width: 100, height: 80, channels: 3, background: '#225588' } }).jpeg().toBuffer();
  const attachment = new FormData();
  attachment.append('images', new Blob([image], { type: 'image/jpeg' }), 'conversation-fixture.jpg');
  const attached = await api.sendMessageImages(id, attachment, buyer.accessToken);
  assert.equal(attached.images.length, 1);
  assert.match(await api.conversationImage(id, attached.images[0], buyer.accessToken), /^data:image\//);
  await assert.rejects(api.conversationImage(id, attached.images[0], outsider.accessToken), { status: 404 });
});

test('native Socket.IO carries message and read events only after scoped authentication', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  const seller = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const buyer = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  t.after(async () => { await api.nativeLogout(seller.refreshToken); await api.nativeLogout(buyer.refreshToken); });
  const sellerProfile = await api.nativeMe(seller.accessToken);
  const mongo = await MongoClient.connect(profile.mongo);
  const listings = mongo.db().collection('ads');
  const fixture = await listings.findOne({ nat005Fixture: 0 });
  assert.ok(fixture, 'Start the isolated API with market fixtures');
  const adId = new ObjectId();
  const { nat005Fixture, ...listing } = fixture;
  await listings.insertOne({ ...listing, _id: adId, storeProfileId: null,
    userId: new ObjectId(sellerProfile.id), title: 'اختبار رسائل سوقك المحلية' });
  let supportMessageId;
  t.after(async () => {
    try {
      if (supportMessageId) await mongo.db().collection('supportmessages').deleteOne({ _id: new ObjectId(supportMessageId) });
      await listings.deleteOne({ _id: adId });
    } finally { await mongo.close(); }
  });
  const common = { autoConnect: false, reconnection: false, transports: ['websocket'],
    extraHeaders: { Origin: 'https://souqak-yem.com', 'X-Souqak-Native-Socket': '1' } };
  const rejected = io(origin, { ...common, auth: { token: seller.accessToken } });
  t.after(() => rejected.disconnect());
  const unauthorized = waitForEvent(rejected, 'connect_error');
  rejected.connect();
  assert.equal((await unauthorized).message, 'Unauthorized');

  const receiver = io(origin, { ...common, auth: { token: seller.accessToken, appType: 'native' } });
  const sender = io(origin, { ...common, auth: { token: buyer.accessToken, appType: 'native' } });
  t.after(() => { receiver.disconnect(); sender.disconnect(); });
  const connect = Promise.all([waitForEvent(receiver, 'connect'), waitForEvent(sender, 'connect')]);
  receiver.connect();
  sender.connect();
  await connect;
  const support = waitForEvent(sender, 'support:my_new_message');
  const supportForm = new FormData();
  supportForm.set('text', 'اختبار التحديث الفوري للدعم');
  const supportMessage = await api.sendSupportMessage(supportForm, buyer.accessToken);
  supportMessageId = supportMessage._id;
  assert.equal((await support).message._id, supportMessage._id);
  const guest = await fetch(origin + '/api/auth/native/conversations/open', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adId })
  });
  assert.equal(guest.status, 401);
  await assert.rejects(api.openConversation(String(adId), seller.accessToken), { status: 400 });
  const report = { category: 'محتوى الإعلان', reason: 'أخرى', details: 'بلاغ من بيانات الاختبار المعزولة' };
  const guestReport = await fetch(`${origin}/api/auth/native/ads/${adId}/report`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report)
  });
  assert.equal(guestReport.status, 401);
  await listings.updateOne({ _id: adId }, { $set: { status: 'pending' } });
  try {
    await assert.rejects(api.reportAd(String(adId), report, buyer.accessToken), { status: 404 });
  } finally {
    await listings.updateOne({ _id: adId }, { $set: { status: 'approved' } });
  }
  await api.reportAd(String(adId), report, buyer.accessToken);
  await listings.updateOne({ _id: adId }, { $set: { sold: true } });
  try {
    await assert.rejects(api.openConversation(String(adId), buyer.accessToken), { status: 409 });
  } finally {
    await listings.updateOne({ _id: adId }, { $set: { sold: false } });
  }
  const id = await api.openConversation(String(adId), buyer.accessToken);
  const receive = waitForEvent(receiver, 'conversation:new_message');
  const sent = await api.sendMessage(id, 'اختبار وصول الرسالة', buyer.accessToken);
  assert.equal((await receive).message._id, sent.id);
  const read = waitForEvent(sender, 'conversation:read');
  await api.markConversationRead(id, seller.accessToken);
  assert.equal((await read).conversationId, id);
  assert.equal((await api.messages(id, buyer.accessToken)).find((message) => message.id === sent.id)?.read, true);
  const sellerId = sellerProfile.id;
  assert.equal((await api.conversation(id, buyer.accessToken)).counterpart, sellerId);
  await api.conversationAction(id, 'pin', buyer.accessToken);
  await api.conversationAction(id, 'mute', buyer.accessToken);
  const settings = await api.conversation(id, buyer.accessToken);
  assert.equal(settings.pinned, true);
  assert.equal(settings.muted, true);
  assert.equal((await api.conversation(id, seller.accessToken)).muted, false);
  await api.conversationAction(id, 'unpin', buyer.accessToken);
  await api.conversationAction(id, 'unmute', buyer.accessToken);
  await api.hideConversationMessage(id, sent.id, buyer.accessToken);
  assert.equal((await api.messages(id, buyer.accessToken)).some((message) => message.id === sent.id), false);
  assert.equal((await api.messages(id, seller.accessToken)).some((message) => message.id === sent.id), true);
  await api.setBlocked(sellerId, true, buyer.accessToken);
  try {
    assert.ok((await api.blockedProfiles(buyer.accessToken)).some(({ id }) => id === sellerId));
    await assert.rejects(api.openConversation(String(adId), buyer.accessToken), { status: 403 });
    await assert.rejects(api.sendMessage(id, 'رسالة بعد الحظر', seller.accessToken),
      (error) => error.status === 403);
  } finally {
    await api.setBlocked(sellerId, false, buyer.accessToken);
  }
  await api.conversationAction(id, 'hide', buyer.accessToken);
  assert.equal((await api.conversations(buyer.accessToken)).some((item) => item.id === id), false);
  assert.equal((await api.conversations(seller.accessToken)).some((item) => item.id === id), true);

  const db = mongo.db();
  const conversationId = new ObjectId(id);
  const close = () => api.closeConversationSale(id, 120, 'SAR', seller.accessToken);
  assert.equal((await api.conversation(id, seller.accessToken)).canCloseSale, true);
  assert.equal((await api.conversation(id, buyer.accessToken)).canCloseSale, false);
  await assert.rejects(api.closeConversationSale(id, 120, 'SAR', buyer.accessToken), { status: 403 });

  const collection = 'conversationmessages';
  const { options } = await db.listCollections({ name: collection }).next();
  try {
    await db.command({ collMod: collection, validator: { conversationId: { $ne: conversationId } },
      validationLevel: 'strict', validationAction: 'error' });
    await assert.rejects(close(), { status: 500 });
    assert.equal((await listings.findOne({ _id: adId })).sold, false);
    assert.equal((await db.collection('conversations').findOne({ _id: conversationId })).isClosed, false);
  } finally {
    await db.command({ collMod: collection, validator: options.validator ?? {},
      validationLevel: options.validationLevel ?? 'strict', validationAction: options.validationAction ?? 'error' });
  }

  const loseResponse = createApiClient({ development: true, transport: async (...request) => {
    const response = await profile.transport(...request);
    assert.equal(response.status, 200);
    throw new Error('Simulated connection loss after server response');
  } });
  const replay = async () => {
    const response = await fetch(origin + '/api/auth/native/conversations/' + id + '/close', {
      method: 'POST', headers: { Authorization: 'Bearer ' + seller.accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ finalPrice: 120, finalCurrency: 'SAR' }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const [, ...results] = await Promise.all([
    assert.rejects(loseResponse.closeConversationSale(id, 120, 'SAR', seller.accessToken)),
    replay(), replay(),
  ]);
  results.push(await replay());
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[1], results[2]);
  assert.equal(results[0].sale.price, 120);
  await assert.rejects(api.closeConversationSale(id, 121, 'SAR', seller.accessToken), { status: 409 });
  assert.equal((await listings.findOne({ _id: adId })).status, 'sold');
  assert.equal(await db.collection('commissions').countDocuments({ adId }), 0);
  assert.equal(await db.collection('soldlistings').countDocuments({ adId }), 0);
  assert.equal(await db.collection(collection).countDocuments({ conversationId, text: /^تم إغلاق المحادثة/ }), 1);
});
