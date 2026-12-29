import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { decodeAds, decodeAuctions, decodeCampaigns, decodeVerified } from '../src/api/marketplace.ts';
import { collapsePages, publicImage } from '../src/features/marketplace/presentation.ts';

import { decodeSellerReviews } from '../src/api/listing-social.ts';
import { createApiClient } from '../src/api/client.ts';
import { currentLocalTestProfile } from './local-test-profile.mjs';

const { origin, mongo: uri, transport } = currentLocalTestProfile();
const api = createApiClient({ development: true, transport });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
async function get(path) {
  const response = await fetch(origin + path, { credentials: 'omit', signal: AbortSignal.timeout(8000), redirect: 'error' });
  assert.equal(response.status, 200, path);
  return response.json();
}
const readAds = async (suffix = '') => decodeAds(await get('/api/ads?limit=20&placementPriority=true' + suffix));

test('rating applies the visible seller score before pagination in both listing APIs', async (t) => {
  const client = await MongoClient.connect(uri);
  const users = client.db().collection('users');
  const ads = client.db().collection('ads');
  const source = await ads.findOne({ nat005Fixture: 0 });
  const { _id, nat005Fixture, ...fixture } = source;
  const userIds = Array.from({ length: 4 }, () => new ObjectId());
  const adIds = Array.from({ length: 4 }, () => new ObjectId());
  const title = 'ratingfixture' + new ObjectId().toHexString();
  t.after(async () => {
    try {
      await ads.deleteMany({ _id: { $in: adIds } });
      await users.deleteMany({ _id: { $in: userIds } });
    } finally { await client.close(); }
  });
  await users.insertMany([[4, 5], [0, 4.5], [4, 0], [0, 0]].map(([sellerRating, resellerRating], i) => ({
    _id: userIds[i], name: `Rating ${userIds[i]}`, email: `${userIds[i]}@rating.invalid`, sellerRating, resellerRating
  })));
  const publishedAt = new Date();
  await ads.insertMany(adIds.map((id, i) => ({
    ...fixture, _id: id, userId: userIds[i], storeProfileId: null, title, publishedAt, createdAt: publishedAt
  })));
  const expected = [adIds[1], adIds[2], adIds[0], adIds[3]].map(String);
  for (const path of ['/api/ads', '/api/ads/smart-search']) {
    const query = new URLSearchParams({ q: title, sort: 'rating', limit: '2', governorateId: String(fixture.governorateId) });
    const pages = await Promise.all([1, 2].map((page) => get(`${path}?${query}&page=${page}`)));
    assert.deepEqual(pages.flatMap(({ items }) => items.map(({ _id }) => _id)), expected, path);
  }
});

test('marketplace reads concrete Express and MongoDB data without modifying commercial rules', async (t) => {
  const client = await MongoClient.connect(uri);
  t.after(() => client.close());
  const db = client.db();
  const index = await db.collection('ads').findOne({ nat005Fixture: 0 });
  assert.ok(index, 'Start the isolated API with --market-fixtures');
  const first = await readAds();
  assert.equal(first.items.length, 20);
  assert.ok(first.pages >= 18);
  assert.equal(first.items[0].id, String(index._id));
  assert.equal(first.items[0].originalPrice, 52000);
  assert.equal(first.items[0].price, 44200);
  assert.ok(first.items[0].sponsoredUntil > Date.now());
  assert.equal(first.items[0].location, 'عدن · كريتر');
  assert.ok(first.items.some((ad) => ad.onContact));
  assert.ok(first.items.some((ad) => ad.images.length === 0));
  assert.ok(['YER_ADEN','YER_SANAA','SAR','USD'].every((value) => first.items.some((ad) => ad.currency === value)));
  const next = await readAds('&page=2&placementRevision=' + first.revision);
  assert.equal(next.page, 2);
  assert.equal(collapsePages([first, next]).length, 40);
  const picture = await fetch(publicImage(origin, first.items[0].images[0]));
  assert.equal(picture.status, 200);
  assert.match(picture.headers.get('content-type'), /image\/webp/);
  await picture.arrayBuffer();
  const detail = await get('/api/ads/' + first.items[0].id);
  assert.equal(detail.title, first.items[0].title);
  assert.ok((await get('/api/categories/main')).some((item) => item.slug === 'nat005-phones'));

  const verified = decodeVerified(await get('/api/stores/discovery/verified'));
  assert.equal(verified.items.length, 12);
  assert.ok(verified.nextCursor);
  const more = decodeVerified(await get('/api/stores/discovery/verified?cursor=' + verified.nextCursor));
  assert.equal(more.items.length, 2);
  assert.equal(new Set([...verified.items, ...more.items].map(({ id }) => id)).size, 14);
  assert.ok([...verified.items, ...more.items].every(({ slug }) => !/-(14|15)$/.test(slug)));
  assert.equal((await get('/api/stores/' + verified.items[0].slug)).store.slug, verified.items[0].slug);

  const auctions = decodeAuctions(await get('/api/auctions?status=live&sort=endingSoon&page=1&pageSize=50'));
  assert.ok(auctions.length >= 3, 'Eligible synthetic auctions must reach the public response');
  assert.equal(auctions.filter(({ endAt }) => endAt - Date.now() < 86_400_000).length, 2);
  assert.ok((await get('/api/auctions/' + auctions[0].id)).auction);

  const query = '/api/purchase-requests/campaigns?position=';
  for (const position of ['home', 'between_ads', 'category']) {
    const slots = decodeCampaigns(await get(query + position));
    assert.equal(slots.length, 2);
    assert.ok(slots.every(({ endsAt }) => endsAt > Date.now()));
  }
  const campaign = await db.collection('purchaserequests').findOne({ nat005Placement: 78 });
  const old = campaign.campaign.startsAt;
  try {
    await db.collection('purchaserequests').updateOne({ _id: campaign._id },
      { $set: { 'campaign.startsAt': new Date(Date.now() - 1000) } });
    const restart = await readAds('&page=2&placementRevision=' + first.revision);
    assert.equal(restart.page, 1);
    assert.notEqual(restart.revision, first.revision);
    assert.equal(decodeCampaigns(await get(query + 'home')).length, 3);
  } finally {
    await db.collection('purchaserequests').updateOne({ _id: campaign._id }, { $set: { 'campaign.startsAt': old } });
  }
});

test('Native search reads category counts, locations and filtered results', async () => {
  const categories = await api.categories();
  const phones = categories.find(({ slug }) => slug === 'nat005-phones');
  assert.ok(phones?.adCount > 0);
  assert.ok(Array.isArray(await api.categoryChildren(phones.id)));
  const area = (await api.governorates()).find(({ name }) => name === 'عدن');
  assert.ok(area);
  const cities = await api.cities(area.id);
  assert.ok(cities.some(({ name }) => name === 'كريتر'));
  const ads = await api.ads({ category: phones.id, filters: { governorateId: area.id, sort: 'price_asc' } });
  assert.ok(ads.items.length);
  assert.ok(ads.items.every(({ location }) => location.includes('عدن')));
  const empty = await api.ads({ smart: true, search: 'zznatui002nomatches' });
  assert.equal(empty.items.length, 0);
  assert.ok(Array.isArray(await api.searchSuggestions('جوال')));
});

test('seller review presentation preserves public attachments and listing context', () => {
  const id = '507f1f77bcf86cd799439011';
  const createdAt = '2026-12-26T12:00:00.000Z';
  const { items: [review] } = decodeSellerReviews({ items: [{
    _id: id, buyerId: { name: 'QA Buyer', avatar: 'buyer.webp' },
    adId: { _id: id, title: 'QA listing' }, createdAt,
    rating: 5, comment: 'QA review', images: ['review.webp'],
  }] });
  assert.equal(review.createdAt, Date.parse(createdAt));
  assert.equal(review.buyerAvatar, 'buyer.webp');
  assert.equal(review.adId, id);
  assert.equal(review.adTitle, 'QA listing');
  assert.deepEqual(review.images, ['review.webp']);
});
