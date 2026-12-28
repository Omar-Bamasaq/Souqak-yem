import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const profile = currentLocalTestProfile();

const api = createApiClient({ development: true, transport: profile.transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

function fixturePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 120] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\nendstream',
  ];
  let document = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = document.length;
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = document.length;
  return `${document}xref\n0 5\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

test('secure orders enforce participants, protect receipts and claim each transition once', async (t) => {
  const { password, access } = JSON.parse(await readFile(new URL('auth-local.json', profile.local), 'utf8'));
  async function login(identifier, mode) {
    return (await api.nativeLogin({ identifier, mode, password })).accessToken;
  }
  const buyer = await login('Nat-Member', 'identifier');
  const seller = await login('nat004a-owner@example.invalid', 'email');
  const outsider = await login('Nat-Family', 'identifier');
  const sellerId = new ObjectId((await api.nativeMe(seller)).id);
  const ad = new ObjectId();
  const disputeAd = new ObjectId();
  const fixtureAds = { $in: [ad, disputeAd] };
  const admin = new ObjectId();
  const mongo = await MongoClient.connect(profile.mongo);
  const db = mongo.db();
  const orders = db.collection('orders');
  const wallets = db.collection('wallets');
  const original = await wallets.findOne({ user: sellerId });
  t.after(async () => {
    try {
      for (const order of await orders.find({ ad: fixtureAds }).toArray()) {
        await db.collection('adminescrowlogs').deleteMany({ targetId: order._id, admin });
        await db.collection('disputes').deleteMany({ order: order._id });
        await db.collection('reviews').deleteMany({ orderId: order._id });
        await db.collection('transactions').deleteMany({ order: order._id });
        for (const { receiptImage } of order.paymentDetails?.payments ?? []) {
          if (/^receipts\/[\w.-]+$/.test(receiptImage)) await rm(new URL(`server/uploads/${receiptImage}`, profile.local), { force: true });
        }
      }
      await orders.deleteMany({ ad: fixtureAds });
      await db.collection('conversations').deleteMany({ adId: fixtureAds });
      await db.collection('ads').deleteMany({ _id: fixtureAds });
      await db.collection('users').deleteOne({ _id: admin });
      if (original) await wallets.replaceOne({ user: sellerId }, original, { upsert: true });
      else await wallets.deleteOne({ user: sellerId });
    } finally { await mongo.close(); }
  });
  await db.collection('users').insertOne({ _id: admin, email: `${admin}@example.invalid`, name: 'Isolated escrow administrator', role: 'admin' });
  await db.collection('ads').insertMany([ad, disputeAd].map((_id) => ({
    _id, title: 'Secure purchase fixture', status: 'approved', price: 50, currency: 'USD', userId: sellerId
  })));
  const request = { adId: String(ad), finalPrice: 50, currency: 'USD', shippingCurrency: 'USD', agreedTerms: true };
  await assert.rejects(api.createSecureOrder(request, buyer), { status: 400 });
  const body = { ...request, idempotencyKey: `fixture-${ad}` };
  const [created, repeated] = await Promise.all([api.createSecureOrder(body, buyer), api.createSecureOrder(body, buyer)]);
  assert.equal(created._id, repeated._id);
  assert.equal(await orders.countDocuments({ ad }), 1);
  const id = created._id;
  const act = (action, payload, token) => api.actOnSecureOrder(id, action, payload, token);
  await assert.rejects(api.createSecureOrder({ ...body, finalPrice: 51 }, buyer), { status: 409 });
  await assert.rejects(api.secureOrder(id, outsider), { status: 403 });
  await assert.rejects(api.secureOrderConversation(id, outsider), { status: 404 });
  assert.equal(await api.secureOrderConversation(id, buyer), await api.secureOrderConversation(id, seller));
  await assert.rejects(act('approve', {}, buyer), { status: 403 });
  assert.equal((await act('approve', {}, seller)).status, 'AWAITING_PAYMENT');
  await assert.rejects(act('reject', { reason: 'late' }, seller), { status: 400 });
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const payment = new FormData();
  payment.append('bankName', 'Isolated fixture bank');
  payment.append('transactionNumber', 'fixture-payment');
  payment.append('paymentReceipt', new Blob([image], { type: 'image/jpeg' }), 'receipt.jpg');
  const pdf = fixturePdf();
  payment.append('transactionNumber', 'fixture-pdf');
  payment.append('paymentReceipt', new Blob([pdf], { type: 'application/pdf' }), 'receipt.pdf');
  const paid = await act('pay', payment, buyer);
  assert.equal(paid.status, 'AWAITING_PAYMENT_CONFIRMATION');
  const filename = paid.paymentDetails.payments[0].receiptImage.split('/').pop();
  assert.match(await api.secureReceipt(id, filename, buyer), /^data:image\/jpeg;base64,/);
  await assert.rejects(api.secureReceipt(id, filename, outsider), { status: 404 });
  const pdfName = paid.paymentDetails.payments[1].receiptImage.split('/').pop();
  assert.equal(Buffer.from(await api.secureReceiptPdf(id, pdfName, buyer), 'base64').toString(), pdf);
  await assert.rejects(api.secureReceiptPdf(id, pdfName, outsider), { status: 404 });
  await assert.rejects(act('pay', payment, buyer), { status: 400 });
  const shipping = new FormData();
  shipping.append('company', 'Fixture');
  shipping.append('trackingNumber', 'fixture-tracking');
  await assert.rejects(act('ship', shipping, seller), { status: 400 });
  const other = await api.createSecureOrder({ ...body, adId: String(disputeAd), idempotencyKey: `fixture-dispute-${ad}` }, buyer);
  const competing = await api.createSecureOrder({ ...body, idempotencyKey: `fixture-competing-${ad}` }, buyer);
  await api.actOnSecureOrder(competing._id, 'approve', {}, seller);
  await api.actOnSecureOrder(competing._id, 'pay', payment, buyer);

  const sellerBalance = async () => (await wallets.findOne({ user: sellerId }))?.balances.find((entry) => entry.currency === 'USD');
  const beforeApproval = await sellerBalance();
  const csrf = 'isolated-secure-order-csrf-fixture';
  const approve = (token, orderId = id) => fetch(`${profile.origin}/api/admin/escrow/orders/${orderId}/confirm-payment`, { method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, Cookie: `csrfToken=${csrf}`, 'X-CSRF-Token': csrf } });
  const sign = (account) => require('jsonwebtoken').sign({ id: String(account) }, access, { algorithm: 'HS256', expiresIn: '5m' });
  assert.equal((await approve(sign(sellerId))).status, 403);
  const approvals = await Promise.all([approve(sign(admin)), approve(sign(admin))]);
  assert.equal(approvals.filter(({ ok }) => ok).length, 1);
  assert.equal((await api.secureOrder(id, buyer)).status, 'PAID_CONFIRMED');
  assert.equal(await db.collection('adminescrowlogs').countDocuments({ targetId: new ObjectId(id), admin, actionType: 'CONFIRM_PAYMENT' }), 1);
  assert.equal((await sellerBalance()).pendingBalance, (beforeApproval?.pendingBalance ?? 0) + paid.sellerAmount);
  assert.equal((await approve(sign(admin), competing._id)).status, 409);
  assert.equal((await api.secureOrder(competing._id, buyer)).status, 'AWAITING_PAYMENT_CONFIRMATION');
  assert.equal((await sellerBalance()).pendingBalance, (beforeApproval?.pendingBalance ?? 0) + paid.sellerAmount);
  assert.equal((await act('ship', shipping, seller)).status, 'SHIPPED');
  const delivery = await Promise.allSettled([act('confirm-delivery', {}, buyer), act('confirm-delivery', {}, buyer)]);
  assert.equal(delivery.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.ok(['DELIVERED', 'COMPLETED'].includes((await api.secureOrder(id, buyer)).status));
  const balance = await sellerBalance();
  assert.equal(balance.availableBalance, (beforeApproval?.availableBalance ?? 0) + paid.sellerAmount);
  assert.equal(balance.pendingBalance, beforeApproval?.pendingBalance ?? 0);
  const review = new FormData();
  for (const [field, value] of Object.entries({ reliability: '5', communication: '4', deliverySpeed: '5', comment: 'Isolated secure order review' })) review.set(field, value);
  await assert.rejects(act('review', review, seller), { status: 404 });
  await act('review', review, buyer);
  assert.equal((await api.secureOrder(id, buyer)).reviewed, true);
  assert.ok((await api.secureOrders('seller', seller)).some(({ _id }) => _id === id));

  await api.actOnSecureOrder(other._id, 'approve', {}, seller);
  await api.actOnSecureOrder(other._id, 'pay', payment, buyer);
  assert.equal((await approve(sign(admin), other._id)).status, 200);
  const openDispute = (token) => api.actOnSecureOrder(other._id, 'dispute', { reason: 'Fixture dispute' }, token);
  const disputes = await Promise.allSettled([openDispute(buyer), openDispute(seller)]);
  assert.equal(disputes.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.equal(await db.collection('disputes').countDocuments({ order: new ObjectId(other._id) }), 1);
  assert.equal((await api.secureOrder(other._id, seller)).status, 'DISPUTED');
});
