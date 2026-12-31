import { createRequire } from 'node:module';
import { readFile, stat } from 'node:fs/promises';
import { ensureDefaultAdministrativeCampaignPlacements } from '../../backend/src/services/adminCampaignPlacements.js';
import { ADMIN_CAMPAIGN_PLACEMENTS } from '../../backend/src/config/adminCampaigns.js';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const mongoose = require('mongoose');
const { ObjectId } = mongoose.mongo;
const uri = 'mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true';
const workspace = new URL('../.expo/nat-003/', import.meta.url);
const { password } = JSON.parse(await readFile(new URL('auth-local.json', workspace), 'utf8'));
const hash = await require('bcryptjs').hash(password, 10);
const placement = process.argv.find(value => value.startsWith('--placement='))?.slice('--placement='.length);
const native = ADMIN_CAMPAIGN_PLACEMENTS.filter(item => item.client === 'native' || item.client === 'both');
if (placement && !native.some(item => item.key === placement)) throw new Error('Unknown Native placement');

await mongoose.connect(uri);
try {
  const db = mongoose.connection.db;
  if (db.databaseName !== 'souqak_nat_004b') throw new Error('Isolated database required');
  const now = new Date();
  const deadline = new Date(Date.now() + 48 * 3600_000);
  const insert = (collection, filter, fields) => db.collection(collection).findOneAndUpdate(filter,
    { $setOnInsert: { ...fields, createdAt: now } }, { upsert: true, returnDocument: 'after' });
  const [buyer, seller, family, admin] = await Promise.all([
    ['QA-Buyer', 'user', '770090001'], ['QA-Seller', 'seller', '770090002'],
    ['QA-Family', 'seller', '770090003'], ['QA-Admin', 'admin', '770090004'],
  ].map(([name, role, phone]) => insert('users', { email: `${name.toLowerCase()}@example.invalid` }, {
    name, role, phone, password: hash, authVersion: 0, loginAttempts: 0, phoneVerifiedAt: now,
    verificationStatus: 'verified', verificationExpiryDate: deadline, isVerifiedSeller: role === 'seller', isEmailVerified: true,
  })));
  const area = await db.collection('governorates').findOne({ slug: 'nat005-aden' });
  const city = await db.collection('cities').findOne({ slug: 'nat005-crater' });
  const example = await db.collection('ads').findOne({ nat005Fixture: 0 });
  if (!area || !city || !example) throw new Error('Start local-api with --auth-fixtures --market-fixtures first');
  for (const [user, storeType] of [[seller, 'store'], [family, 'family-production']]) {
    const plan = await insert('plans', { name: `Owner QA ${storeType}` }, {
      type: storeType, durationInDays: 30, isActive: true, price: 0, currency: 'YER_ADEN',
      features: { inventory: true, delivery: true, discounts: true, customization: true, cart: true, orders: true, advancedCustomization: true },
    });
    await db.collection('plans').updateOne({ _id: plan._id }, { $set: { 'features.cart': true, 'features.orders': true, 'features.advancedCustomization': true } });
    const store = await insert('storeprofiles', { slug: `owner-qa-${storeType}` }, {
      userId: user._id, storeName: `نشاط تأهيل ${storeType}`, storeType, status: 'active', businessActivity: 'تجريبي', logo: example.images[0],
      selectedCategories: [example.categoryId],
    });
    // Repair older isolated fixtures without replacing the owner's configured categories.
    await db.collection('storeprofiles').updateOne({
      _id: store._id, userId: user._id,
      $or: [{ selectedCategories: { $exists: false } }, { selectedCategories: { $size: 0 } }],
    }, { $set: { selectedCategories: [example.categoryId] } });
    const subscription = await insert('storesubscriptions', { storeId: store._id, userId: user._id, planId: plan._id },
      { userId: user._id, planId: plan._id, status: 'active', endDate: deadline });
    await db.collection('storesubscriptions').updateOne(
      { _id: subscription._id, status: 'active', endDate: { $lte: now } }, { $set: { endDate: deadline } },
    );
    const { _id, nat005Fixture, title, ...fields } = example;
    const product = await insert('ads', {
      title: `منتج تأهيل ${storeType}`, userId: user._id, storeProfileId: store._id,
    }, { ...fields, expiresAt: deadline });
    await db.collection('ads').updateOne(
      { _id: product._id, status: 'expired', sold: { $ne: true }, isDeleted: { $ne: true } },
      { $set: { status: 'approved', expiresAt: deadline } },
    );
  }
  const { _id, nat005Fixture, title, ...ad } = example;
  const listing = await insert('ads', { title: 'إعلان تأهيل الشراء الآمن والترويج' }, { ...ad, userId: seller._id, storeProfileId: null, expiresAt: deadline });
  for (const user of [buyer, seller, family]) await insert('wallets', { user: user._id }, {
    balances: ['YER_ADEN', 'SAR', 'USD'].map(currency => ({ currency, availableBalance: currency === 'YER_ADEN' ? 50000 : 500, pendingBalance: 0 })),
  });
  for (const user of [buyer, seller, family]) {
    await db.collection('wallets').updateOne({ user: user._id, balances: { $elemMatch: { available: { $exists: true }, availableBalance: { $exists: false } } } }, {
      $set: { balances: ['YER_ADEN', 'SAR', 'USD'].map(currency => ({ currency, availableBalance: currency === 'YER_ADEN' ? 50000 : 500, pendingBalance: 0 })) }
    });
  }
  await insert('quoterequests', { itemName: 'طلب تسعيرة تأهيل المالك' }, { ownerId: buyer._id, quantity: 2, governorateId: area._id, cityId: city._id, status: 'open', moderationStatus: 'approved', offers: [] });
  await insert('bookingservices', { name: 'قاعة تأهيل المالك' }, {
    type: 'قاعة اجتماعات', ownerId: seller._id, governorateId: area._id, cityId: city._id,
    location: 'موقع اصطناعي، كريتر', phones: [{ type: 'phone', number: seller.phone }], mainImage: example.images[0], status: 'approved',
  });
  const sampleAuction = await db.collection('auctions').findOne({ nat005Fixture: 0 });
  if (sampleAuction) {
    const { _id, nat005Fixture, title, ...auction } = sampleAuction;
    await insert('auctions', { title: 'مزاد تأهيل المالك' }, { ...auction, ownerId: seller._id, startsAt: now, endAt: deadline, endsAt: deadline, status: 'live' });
  }
  const digital = await insert('digitalservicecategories', { slug: 'owner-qa-digital' }, { name: 'خدمات رقمية للتأهيل', isActive: true, isArchived: false });
  await insert('walletservices', { name: 'خدمة رقمية للتأهيل' }, { categoryId: digital._id, isActive: true, pricingType: 'FIXED', unitPrice: 10, currency: 'USD', serviceVersion: 1 });
  await insert('plans', { name: 'ترويج مدفوع للتأهيل' }, { type: 'featured', adServiceType: 'placement', price: 10, currency: 'USD', durationInDays: 2, adPositions: ['home'], isActive: true });

  // Use a selected placement for a visual session so popup and attention limits remain active.
  if (placement) {
    await ensureDefaultAdministrativeCampaignPlacements();
    await db.collection('admincampaigns').updateMany({ key: /^owner-qa-placement-/ }, { $set: { status: 'paused' } });
    const slot = native.find(item => item.key === placement);
    const campaign = await insert('admincampaigns', { key: `owner-qa-placement-${slot.key.replaceAll('.', '-')}` }, {
      name: `تأهيل ${slot.key}`, type: slot.allowedTypes[0], ownerId: admin._id, createdBy: admin._id, updatedBy: admin._id, timezone: 'Asia/Aden',
    });
    const revisionId = new ObjectId();
    await db.collection('admincampaignrevisions').insertOne({ _id: revisionId, campaignId: campaign._id, campaignType: campaign.type,
      version: (campaign.revisionCounter ?? 0) + 1, publishedAt: now, createdAt: now, createdBy: admin._id,
      placements: [slot.key], targeting: { audience: 'all', platforms: ['native'] },
      content: { title: `حملة التأهيل · ${slot.key}`, description: 'بيانات اصطناعية داخل البيئة المعزولة' },
      cta: { label: 'طريقة الاستخدام', url: '/how-it-works', kind: 'internal' },
    });
    await db.collection('admincampaigns').updateOne({ _id: campaign._id }, { $set: {
      status: 'published', emergencyStopped: false, priority: 999, startAt: now, endAt: deadline, currentRevisionId: revisionId,
    }, $inc: { revisionCounter: 1 } });
  }

  const upload = await db.collection('ads').findOne({ title: 'SouqakQA-USB-Photo' });
  const fileCount = await Promise.all((upload?.images ?? []).map(value => {
    const name = /^(?:\/?uploads\/)?([\w-]+\.(?:webp|jpe?g|png))$/i.exec(value)?.[1];
    return name ? stat(new URL(`server/uploads/${name}`, workspace)).then(file => file.isFile() && file.size > 0, () => false) : false;
  }));
  console.log(JSON.stringify({ listingId: String(listing._id), placement: placement ?? null,
    deviceUpload: upload ? { status: upload.status, filesVerified: fileCount.filter(Boolean).length, imageCount: fileCount.length } : null }));
} finally {
  await mongoose.disconnect();
}
