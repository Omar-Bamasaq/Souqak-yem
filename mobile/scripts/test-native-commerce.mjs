import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const origin = 'http://127.0.0.1:5000';
const api = createApiClient({ configuredOrigin: origin, development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;

test('native booking and quote writes retain moderation, ownership and duplicate controls', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const member = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const quote = new ObjectId();
  const createdQuoteIds = [];
  let booking;
  t.after(async () => {
    try {
      await db.collection('quoterequests').deleteMany({ _id: { $in: [quote, ...createdQuoteIds] } });
      if (booking) {
        await db.collection('bookingservices').deleteOne({ _id: booking });
        await db.collection('bookingserviceratings').deleteMany({ bookingServiceId: booking });
      }
    } finally { await mongo.close(); }
  });
  const area = await db.collection('governorates').findOne({ slug: 'nat005-aden' });
  const city = await db.collection('cities').findOne({ slug: 'nat005-crater' });
  await db.collection('quoterequests').insertOne({ _id: quote, ownerId: new ObjectId((await api.nativeMe(owner)).id),
    itemName: `Native commerce ${quote}`, governorateId: area._id, cityId: city._id, quantity: 2,
    status: 'open', moderationStatus: 'approved', offers: [], createdAt: new Date() });
  assert.equal((await api.quotes({ q: String(quote) })).items.length, 1);
  assert.equal((await api.quote(String(quote), undefined, owner)).isOwner, true);
  const offer = { price: '100', availableQuantity: '2', currency: 'SAR' };
  await assert.rejects(api.submitQuoteOffer(String(quote), offer, owner), { status: 403 });
  await api.submitQuoteOffer(String(quote), offer, member);
  await assert.rejects(api.submitQuoteOffer(String(quote), offer, member), { status: 409 });
  assert.equal((await api.quote(String(quote))).offers.length, 0);
  const detail = await api.quote(String(quote), undefined, owner);
  assert.equal(detail.offers.length, 1);
  assert.equal(detail.offers[0].contactPhone, '');
  assert.ok((await api.ownQuotes(true, member)).some(({ _id }) => _id === String(quote)));
  assert.ok(!(await api.ownQuotes(false, member)).some(({ _id }) => _id === String(quote)));
  const selection = { offerId: detail.offers[0]._id };
  await assert.rejects(api.quoteAction(String(quote), selection, member), { status: 403 });
  assert.equal((await api.quoteAction(String(quote), selection, owner)).status, 'awarded');
  await assert.rejects(api.quoteAction(String(quote), selection, owner), { status: 409 });
  assert.equal((await api.quote(String(quote), undefined, member)).offers.length, 0);
  const newQuote = new FormData();
  for (const [key, value] of Object.entries({ itemName: 'Fixture lifecycle', quantity: '2', governorateId: String(area._id), cityId: String(city._id) })) newQuote.set(key, value);
  const createdQuote = await api.createQuote(newQuote, owner);
  createdQuoteIds.push(new ObjectId(createdQuote._id));
  await assert.rejects(api.quoteAction(createdQuote._id, { status: 'closed' }, member), { status: 403 });
  assert.equal((await api.quoteAction(createdQuote._id, { status: 'closed' }, owner)).status, 'closed');
  const flagged = await api.createQuote(newQuote, owner);
  createdQuoteIds.push(new ObjectId(flagged._id));
  await assert.rejects(api.quoteAction(flagged._id, { reason: 'Fixture' }, owner), { status: 400 });
  assert.deepEqual(Object.keys(await api.quoteAction(flagged._id, { reason: 'Fixture' }, member)).sort(), ['message', 'ok']);
  await assert.rejects(api.quote(flagged._id), { status: 404 });

  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const [type] = await api.bookingTypes();
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: `Native booking ${quote}`, type, governorateId: String(area._id),
    cityId: String(city._id), location: 'Fixture', phones: '[{"value":"777000123"}]', whatsapp: '[]' })) form.set(key, value);
  form.set('images', new Blob([image], { type: 'image/jpeg' }), 'booking.jpg');
  const request = await api.submitBooking(form, owner);
  booking = new ObjectId(request.id);
  assert.equal(request.status, 'pending');
  assert.ok((await api.ownBookings(owner)).some(({ id }) => id === request.id));
  assert.ok(!(await api.ownBookings(member)).some(({ id }) => id === request.id));
  const filters = { type, governorateId: String(area._id), cityId: String(city._id) };
  assert.ok(!(await api.bookings(filters)).some(({ id }) => id === request.id));
  await db.collection('bookingservices').updateOne({ _id: booking }, { $set: { status: 'approved' } });
  await api.rateBooking(request.id, 5, member);
  await assert.rejects(api.rateBooking(request.id, 5, member), { status: 409 });
  assert.equal((await api.bookingRatings(member))[request.id], 5);
  assert.equal((await api.bookings(filters)).find(({ id }) => id === request.id)?.rating, 5);

  assert.equal((await fetch(`${origin}/api/auth/native/commerce/wallet`)).status, 401);
  assert.ok(Array.isArray(await api.wallet(member)));
  assert.ok(Array.isArray(await api.walletHistory(member)));
  assert.ok((await api.referralSummary(member)).profile.referralCode);
  assert.ok(Array.isArray(await api.referralCommissions(1, member)));
});

test('digital catalog hides inactive services and orders are scoped to their owner', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const member = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const category = new ObjectId();
  const service = new ObjectId();
  const inactive = new ObjectId();
  const order = new ObjectId();
  const key = `native-fixture-${order}`;
  const fees = db.collection('walletservicefeesettings');
  const feeSelector = { key: 'wallet-services' };
  const originalFees = await fees.findOne(feeSelector);
  t.after(async () => {
    try {
      const filter = { $or: [{ _id: order }, { idempotencyKey: key }] };
      for (const row of await db.collection('walletserviceorders').find(filter).toArray()) {
        if (/^receipts\/[\w.-]+$/.test(row.paymentReceipt ?? '')) {
          await rm(new URL(`../.expo/nat-003/server/uploads/${row.paymentReceipt}`, import.meta.url), { force: true });
        }
      }
      await db.collection('walletserviceorders').deleteMany(filter);
      await db.collection('draftactions').deleteMany({ serviceId: service });
      await db.collection('walletservices').deleteMany({ _id: { $in: [service, inactive] } });
      await db.collection('digitalservicecategories').deleteOne({ _id: category });
      if (originalFees) await fees.replaceOne(feeSelector, originalFees, { upsert: true });
      else await fees.deleteOne(feeSelector);
    } finally { await mongo.close(); }
  });
  await fees.updateOne(feeSelector, { $set: { feeBandVersion: 2, feeBands: [{ currency: 'USD', minimumAmount: 0, maximumAmount: 20, feeAmount: 1 }] } }, { upsert: true });
  await db.collection('digitalservicecategories').insertOne({ _id: category, slug: `fixture-${category}`, name: 'Fixture', isActive: true, isArchived: false });
  await db.collection('walletservices').insertMany([{ _id: service, categoryId: category, name: 'Active', isActive: true, pricingType: 'FIXED', unitPrice: 10, currency: 'USD', serviceVersion: 1, createdAt: new Date(Date.now() - 60_000) },
    { _id: inactive, categoryId: category, name: 'Inactive', isActive: false }]);
  await db.collection('walletserviceorders').insertOne({ _id: order, user: new ObjectId((await api.nativeMe(owner)).id), service, status: 'QUOTE_OFFERED', serviceName: 'Active' });
  assert.ok((await api.digitalCategories()).some(({ _id }) => _id === String(category)));
  const catalog = await api.digitalCatalog();
  assert.ok(catalog.some(({ _id }) => _id === String(service)));
  assert.ok(!catalog.some(({ _id }) => _id === String(inactive)));
  assert.equal((await fetch(`${origin}/api/auth/native/commerce/digital-orders`)).status, 401);
  assert.ok((await api.digitalOrders(owner)).some(({ _id }) => _id === String(order)));
  assert.ok(!(await api.digitalOrders(member)).some(({ _id }) => _id === String(order)));
  const draft = await api.saveDigitalDraft({ serviceId: String(service), data: { quantity: 1, serviceVersion: 1, formSchemaVersion: 1, whatsappNumber: '777000123', answers: {} } }, owner);
  assert.ok((await api.digitalDrafts(owner)).some((row) => row._id === draft._id));
  assert.equal((await api.resumeDigitalDraft(draft._id, owner)).data.serviceVersion, 1);
  await assert.rejects(api.resumeDigitalDraft(draft._id, member), { status: 404 });
  assert.equal((await api.digitalServiceVersion(String(service), 1)).name, 'Active');
  const body = { orderType: 'catalog', serviceId: String(service), quantity: 1, serviceVersion: 1, formSchemaVersion: 1, whatsappNumber: '777000123', idempotencyKey: key, draftActionId: draft._id };
  const created = await api.createDigitalOrder(body, owner);
  assert.equal(created.status, 'AWAITING_PAYMENT');
  assert.equal((await api.createDigitalOrder(body, owner))._id, created._id);
  await assert.rejects(api.createDigitalOrder({ ...body, customerNotes: 'changed' }, owner), { status: 409 });
  await assert.rejects(api.acceptDigitalQuote(String(order), member), { status: 400 });
  assert.equal((await api.acceptDigitalQuote(String(order), owner)).status, 'AWAITING_PAYMENT');
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const receipt = new FormData();
  receipt.set('paymentReceipt', new Blob([image], { type: 'image/jpeg' }), 'receipt.jpg');
  await assert.rejects(api.digitalPayment(String(order), receipt, member), { status: 400 });
  const submitted = await api.digitalPayment(String(order), receipt, owner);
  assert.equal(submitted.status, 'PAYMENT_REVIEW');
  const filename = submitted.paymentReceipt.split('/').at(-1);
  assert.match((await api.digitalReceipt(String(order), filename, owner)).data, /^data:image\//);
  await assert.rejects(api.digitalReceipt(String(order), filename, member), { status: 404 });
  await assert.rejects(api.digitalPayment(String(order), receipt, owner), { status: 400 });
});

test('native support shares the existing inbox and restricts attachment access to its owner', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const member = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  let messageId;
  t.after(async () => {
    try { if (messageId) await mongo.db().collection('supportmessages').deleteOne({ _id: new ObjectId(messageId) }); }
    finally { await mongo.close(); }
  });
  assert.equal((await fetch(origin + '/api/auth/native/support/messages')).status, 401);
  assert.ok((await api.supportFaqs(owner)).length > 0);
  const image = await require('sharp')({ create: { width: 48, height: 48, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const form = new FormData();
  form.set('text', 'Native support fixture');
  form.set('images', new Blob([image], { type: 'image/jpeg' }), 'support.jpg');
  const message = await api.sendSupportMessage(form, owner);
  messageId = message._id;
  assert.ok((await api.supportMessages(owner)).some((item) => item._id === messageId));
  assert.ok(!(await api.supportMessages(member)).some((item) => item._id === messageId));
  const filename = message.images[0].split('/').pop();
  assert.match(await api.supportAttachment(filename, owner), /^data:image\/jpeg;base64,/);
  await assert.rejects(api.supportAttachment(filename, member), { status: 404 });
  assert.equal((await api.deleteSupportConversation(owner)).ok, true);
});

test('native brokerage observes the server switch and preserves the native token boundary', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const token = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const settings = mongo.db().collection('systemsettings');
  const previous = await settings.findOne({});
  assert.ok(previous);
  const filter = { _id: previous._id };
  t.after(async () => {
    try {
      await settings.updateOne(filter, previous.brokerageEnabled === undefined
        ? { $unset: { brokerageEnabled: '' } } : { $set: { brokerageEnabled: previous.brokerageEnabled } });
    } finally { await mongo.close(); }
  });
  await settings.updateOne(filter, { $set: { brokerageEnabled: false } });
  assert.equal(await api.brokerageEnabled(), false);
  await assert.rejects(api.brokerageRead('campaigns', token), { status: 403 });
  await assert.rejects(api.brokerageAction('profiles/me/activate', {}, token), { status: 403 });
  await settings.updateOne(filter, { $set: { brokerageEnabled: true } });
  assert.equal(await api.brokerageEnabled(), true);
  assert.equal((await fetch(origin + '/api/auth/native/brokerage/campaigns')).status, 401);
  const campaignPage = await api.brokerageRead('campaigns?state=ACTIVE', token);
  assert.ok(Array.isArray(campaignPage.items));
  assert.ok(Array.isArray(await api.brokerageRead('memberships/my', token)));
  await assert.rejects(api.brokerageRead('campaigns?limit=99999', token), { status: 400 });
  assert.equal((await fetch(origin + '/api/brokerage/campaigns', { headers: { Authorization: 'Bearer ' + token } })).status, 403);
});

test('seller owns campaign writes and both parties complete a manual brokerage membership', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const seller = (await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password })).accessToken;
  const broker = (await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password })).accessToken;
  const buyer = (await api.nativeLogin({ identifier: 'Nat-Family', mode: 'identifier', password })).accessToken;
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const settings = await db.collection('systemsettings').findOne({});
  const sellerId = new ObjectId((await api.nativeMe(seller)).id);
  const brokerId = new ObjectId((await api.nativeMe(broker)).id);
  const buyerId = (await api.nativeMe(buyer)).id;
  const originalBroker = await db.collection('brokerprofiles').findOne({ userId: brokerId });
  const adId = new ObjectId();
  const otherAdId = new ObjectId();
  const originalSeller = await db.collection('users').findOne({ _id: sellerId });
  let campaignId;
  t.after(async () => {
    try {
      if (campaignId) await db.collection('brokeragememberships').deleteMany({ campaignId: new ObjectId(campaignId) });
      await db.collection('brokeragedeals').deleteMany({ adId });
      await db.collection('brokerageevidences').deleteMany({ adId });
      if (originalBroker) await db.collection('brokerprofiles').replaceOne({ _id: originalBroker._id }, originalBroker);
      else await db.collection('brokerprofiles').deleteOne({ userId: brokerId });
      await db.collection('brokeragecampaigns').deleteMany({ adId: { $in: [adId, otherAdId] } });
      await db.collection('ads').deleteMany({ _id: { $in: [adId, otherAdId] } });
      await db.collection('users').updateOne({ _id: sellerId }, { $set: { role: originalSeller.role } });
      await db.collection('systemsettings').updateOne({ _id: settings._id }, settings.brokerageEnabled === undefined
        ? { $unset: { brokerageEnabled: '' } } : { $set: { brokerageEnabled: settings.brokerageEnabled } });
    } finally { await mongo.close(); }
  });
  await db.collection('systemsettings').updateOne({ _id: settings._id }, { $set: { brokerageEnabled: true } });
  await db.collection('users').updateOne({ _id: sellerId }, { $set: { role: 'seller' } });
  await db.collection('ads').insertMany([
    { _id: adId, userId: sellerId, title: 'Fixture seller brokerage', status: 'approved' },
    { _id: otherAdId, userId: brokerId, title: 'Fixture non-owned brokerage', status: 'approved' },
  ]);
  const form = { adId: String(adId), type: 'MANUAL_APPROVAL', rewardType: 'FIXED', rewardValue: 150, rewardCurrency: 'YER_ADEN' };
  await assert.rejects(api.brokerageAction('campaigns', { ...form, adId: String(otherAdId) }, seller), { status: 404 });
  await assert.rejects(api.brokerageAction('campaigns', form, broker), { status: 403 });
  const campaign = await api.brokerageAction('campaigns', form, seller);
  campaignId = campaign._id;
  assert.ok((await api.brokerageRead('campaigns/my', seller)).some((row) => row._id === campaignId));
  assert.equal((await api.brokerageAction('campaigns/' + campaignId, { rewardValue: 200 }, seller)).rewardValue, 200);
  const membership = await api.brokerageAction('campaigns/' + campaignId + '/join', {}, broker);
  assert.equal(membership.state, 'REQUEST_SENT');
  const memberPath = 'campaigns/' + campaignId + '/memberships';
  await assert.rejects(api.brokerageRead(memberPath, broker), { status: 403 });
  assert.ok((await api.brokerageRead(memberPath, seller)).some((row) => row._id === membership._id));
  await assert.rejects(api.brokerageAction('memberships/' + membership._id + '/approve', {}, broker), { status: 400 });
  assert.equal((await api.brokerageAction('memberships/' + membership._id + '/approve', {}, seller)).state, 'ACTIVE');
  assert.equal((await api.brokerageAction('memberships/' + membership._id + '/withdraw', {}, broker)).state, 'WITHDRAWN');
  assert.equal((await api.brokerageAction('campaigns/' + campaignId + '/suspend', {}, seller)).state, 'SUSPENDED');
  await api.brokerageAction('campaigns/' + campaignId + '/suspend', {}, seller);
  const joined = await api.brokerageAction('campaigns/' + campaignId + '/join', {}, broker);
  await api.brokerageAction('memberships/' + joined._id + '/approve', {}, seller);
  await db.collection('brokeragememberships').updateOne({ _id: new ObjectId(joined._id) }, { $set: { createdAt: new Date(Date.now() - 24 * 3600_000) } });
  const evidence = await api.brokerageAction('evidence', { adId: String(adId), type: 'REFERRAL_CODE_ENTERED', referralCode: joined.referralCode }, buyer);
  assert.equal(evidence.state, 'VERIFIED');
  await assert.rejects(api.brokerageRead('memberships/' + joined._id + '/evidence', buyer), { status: 403 });
  const deal = await api.brokerageAction('deals', { adId: String(adId), buyerId, brokerProfileId: joined.brokerProfileId, finalAdPrice: 2000, primaryEvidenceId: evidence._id }, seller);
  const base = 'deals/' + deal._id;
  await assert.rejects(api.brokerageAction(base + '/confirm-broker', {}, buyer), { status: 400 });
  await assert.rejects(api.brokerageAction(base + '/confirm-buyer', {}, buyer), { status: 400 });
  assert.equal((await api.brokerageAction(base + '/confirm-broker', {}, broker)).state, 'PENDING_BUYER_CONFIRM');
  await assert.rejects(api.brokerageAction(base + '/confirm-buyer', {}, seller), { status: 400 });
  const before = await db.collection('brokerprofiles').findOne({ userId: brokerId });
  const confirmations = await Promise.all(Array.from({ length: 3 }, () => api.brokerageAction(base + '/confirm-buyer', {}, buyer)));
  assert.ok(confirmations.every(({ state }) => state === 'CONFIRMED'));
  const profile = await db.collection('brokerprofiles').findOne({ userId: brokerId });
  assert.equal(profile.successfulDealCount, before.successfulDealCount + 1);
  assert.equal(await db.collection('brokerageauditlogs').countDocuments({ entityId: new ObjectId(deal._id), action: 'DEAL_CONFIRMED' }), 1);
  t.after(async () => {
    const cleanup = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
    try {
      for (const name of ['brokeragecomplaints', 'brokeragereviews']) await cleanup.db().collection(name).deleteMany({ dealId: new ObjectId(deal._id) });
    } finally { await cleanup.close(); }
  });
  const complaint = { dealId: deal._id, againstParty: 'SELLER', againstUserId: String(sellerId), reason: 'Complaint integration fixture' };
  await assert.rejects(api.brokerageAction('complaints', { ...complaint, againstUserId: String(brokerId) }, buyer), { status: 403 });
  assert.equal((await api.brokerageAction('complaints', complaint, buyer)).complainantParty, 'BUYER');
  const review = { dealId: deal._id, subjectId: String(brokerId), subjectType: 'BROKER', rating: 4, text: 'Broker review integration fixture.' };
  await assert.rejects(api.brokerageAction('reviews', review, broker), { status: 403 });
  assert.equal((await api.brokerageAction('reviews', review, buyer)).state, 'SUBMITTED');
  await assert.rejects(api.brokerageAction('reviews', review, buyer), { status: 400 });
});
