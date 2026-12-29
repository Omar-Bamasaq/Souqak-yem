import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiClient } from '../src/api/client.ts';
import { decodeAdDetail, decodeAds, decodeCampaigns, decodeVerified } from '../src/api/marketplace.ts';

test('listing specifications keep false, zero, and populated labels', () => {
  const listing = decodeAdDetail({ _id: '000000000000000000000010', title: 'إعلان', attributes: [
    { attributeId: { label: 'الضمان' }, value: false },
    { attributeId: { name: 'المسافة' }, value: 0 },
    { attributeId: { label: 'الألوان' }, value: ['أبيض', 'أسود'] },
    { attributeId: { label: 'فارغ' }, value: '' },
    { attributeId: '000000000000000000000020', value: 'مجهول' },
  ] });
  assert.deepEqual(listing.specifications, [
    { label: 'الضمان', value: 'لا' },
    { label: 'المسافة', value: '0' },
    { label: 'الألوان', value: 'أبيض، أسود' },
  ]);
});

test('listing contacts honor visibility and build only dialable destinations', () => {
  const listing = { _id: '000000000000000000000010', title: 'إعلان',
    contactInfo: { showPhone: false, phone: '+967 777 123 456', showWhatsApp: true, whatsapp: '00967 777123456' } };
  assert.deepEqual(decodeAdDetail(listing).contact, { phones: [], whatsapp: ['967777123456'], whatsappOrdering: false, email: '' });
  assert.deepEqual(decodeAdDetail({ ...listing, storeProfileId: {
    phone: '+967 (777) 123-456', whatsapp: [{ value: 'https://untrusted.example' }], email: 'info@example.invalid',
    whatsappOrderingEnabled: true,
  } }).contact, { phones: ['+967777123456'], whatsapp: [], whatsappOrdering: true, email: 'info@example.invalid' });
  assert.equal(decodeAdDetail(listing).detailStoreType, null);
  assert.equal(decodeAdDetail({ ...listing, storeProfileId: { storeType: 'family-production' } }).detailStoreType, 'family-production');
  assert.equal(decodeAdDetail({ ...listing, storeProfileId: { storeType: 'store' } }).detailStoreType, 'store');
});
import { collapsePages, publicImage, marketMoney } from '../src/features/marketplace/presentation.ts';

const origin = 'http://127.0.0.1:5000';
const a = 'a'.repeat(24);
const b = 'b'.repeat(24);
const revision = 'c'.repeat(64);
const ad = { _id: a, title: 'عرض', price: 100, currency: 'SAR', discountEnabled: true, originalPrice: 100, unitPrice: 70 };
const page = (items, pageNumber = 1) => decodeAds({ page: pageNumber, pages: 3, placementRevision: revision,
  placementRefreshInMs: 1200, items });

test('uses server-calculated discount, respects known currencies and tolerates missing optional media', () => {
  const offer = page([ad]).items[0];
  assert.equal(offer.price, 70);
  assert.equal(offer.originalPrice, 100);
  assert.deepEqual(offer.images, []);
  assert.equal(page([{ ...ad, unitPrice: 120, inventoryEnabled: false, stockQuantity: 0 }]).items[0].stock, null);
  assert.equal(page([{ ...ad, discountEnabled: false }]).items[0].originalPrice, null);
  assert.equal(page([{ ...ad, currency: 'FAKE' }]).items[0].currency, null);
  for (const code of ['YER', 'YER_ADEN', 'YER_SANAA', 'SAR', 'USD']) assert.ok(marketMoney(125, code));
});

test('keeps server ordering, deduplicates pages, and drops a superseded placement sequence', () => {
  assert.deepEqual(collapsePages([page([ad]), page([{ ...ad, _id: b }, ad], 2)]).map(({ id }) => id), [a, b]);
  assert.deepEqual(collapsePages([page([ad]), page([{ ...ad, _id: b }])]).map(({ id }) => id), [b]);
});

test('displays only explicitly supplied seller and commerce metadata', () => {
  const absent = page([ad]).items[0];
  assert.equal(absent.sellerName, '');
  assert.equal(absent.contacts, null);
  const listed = page([{ ...ad, contactsCount: 0, inventoryEnabled: true, stockQuantity: 0,
    userId: { name: 'بائع', avatar: 'seller.png' },
    storeProfileId: { storeName: 'منتجات يمنية', storeType: 'family-production', logo: 'family.png' } }]).items[0];
  assert.equal(listed.sellerName, 'منتجات يمنية');
  assert.equal(listed.sellerStore, 'أسرة منتجة');
  assert.equal(listed.sellerImage, 'family.png');
  assert.equal(listed.stock, 0);
  assert.equal(listed.contacts, 0);
  assert.equal(marketMoney(135000, 'USD'), '135,000 $');
});

test('platform rating is public and invalid aggregate data is rejected', async () => {
  let body = { avgRating: 4.75, totalCount: 12 };
  const client = createApiClient({ development: true, transport: async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/platform-reviews/stats');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Authorization, undefined);
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  } });
  assert.deepEqual(await client.platformRating(), { average: 4.75, count: 12 });
  body = { avgRating: 6, totalCount: 12 };
  await assert.rejects(client.platformRating());
});

test('rejects private, external, encoded and malformed image paths', () => {
  for (const path of ['https://elsewhere.test/uploads/item.png', 'receipts/a.png', '../x.png',
    '%2e%2e/x.png', 'public-img.php', origin + '/api/private/a.png', origin + '/uploads/a.png?token=abc']) {
    assert.equal(publicImage(origin, path), null, path);
  }
  assert.equal(publicImage(origin, '/uploads/public-demo.webp'), origin + '/uploads/public-demo.thumb.webp');
  assert.equal(publicImage(origin, 'old-photo.jpg'), origin + '/uploads/old-photo.jpg');
});

test('validates public cursor pagination and campaign expiry shape', () => {
  assert.throws(() => decodeVerified({ items: [], nextCursor: 'bad' }));
  assert.throws(() => decodeCampaigns([{ _id: a, product: ad, serviceType: 'placement', endsAt: 'today' }]));
  assert.equal(decodeCampaigns([{ _id: a, product: ad, serviceType: 'placement',
    endsAt: '2026-12-15T12:00:00.000Z', rotationIntervalSeconds: 4 }])[0].delay, 4000);
});

test('market endpoints use the common cookie-free client and preserve placement revision', async () => {
  const calls = [];
  const api = createApiClient({ development: true, transport: async (url, opts) => {
    calls.push({ url: new URL(url), opts });
    return new Response(JSON.stringify({ page: 1, pages: 2, placementRevision: revision, items: [ad] }),
      { headers: { 'Content-Type': 'application/json' } });
  } });
  await api.ads({ page: 2, revision, search: 'a.*b' });
  assert.equal(calls[0].url.searchParams.get('placementRevision'), revision);
  assert.equal(calls[0].url.searchParams.get('q'), 'a\\.\\*b');
  assert.equal(calls[0].opts.credentials, 'omit');
  assert.equal(calls[0].opts.redirect, 'error');
  assert.equal(calls[0].opts.headers.Authorization, undefined);
});
