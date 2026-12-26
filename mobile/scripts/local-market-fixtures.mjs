import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const categoryNames = [
  ['nat005-phones', 'جوالات وإلكترونيات'],
  ['nat005-vehicles', 'مركبات'],
  ['furniture', 'أثاث ومنزل'],
  ['nat005-cameras', 'تصوير وصوتيات'],
  ['nat005-appliances', 'أجهزة منزلية'],
  ['nat005-fashion', 'أزياء وإكسسوارات'],
];
const examples = [
  ['هاتف ذكي بحالة ممتازة', '#d9e5f2', '#314460', '<rect x="161" y="24" width="81" height="151" rx="13"/><rect x="170" y="34" width="63" height="127" rx="7" fill="#a7bade"/>'],
  ['سيارة عائلية اقتصادية', '#e7e8ee', '#344d69', '<path d="M99 127l25-40q7-11 22-15h84q16 2 36 26l24 5 10 37H99z"/><circle cx="145" cy="140" r="17" fill="#1f2937"/><circle cx="257" cy="140" r="17" fill="#1f2937"/>'],
  ['أريكة مودرن للمجلس', '#eee3d6', '#967563', '<rect x="117" y="72" width="165" height="73" rx="19"/><rect x="96" y="103" width="205" height="52" rx="13" fill="#a98773"/><path d="M116 153v14m166-14v14" stroke="#675449" stroke-width="7"/>'],
  ['كاميرا رقمية مع العدسة', '#e0e6d9', '#52605a', '<rect x="119" y="80" width="163" height="84" rx="15"/><rect x="149" y="66" width="57" height="21" rx="6"/><circle cx="202" cy="121" r="34" fill="#293545"/><circle cx="202" cy="121" r="23" fill="#6c8297"/>'],
  ['ماكينة قهوة منزلية', '#e8ddd8', '#6e5960', '<rect x="138" y="37" width="120" height="118" rx="14"/><rect x="155" y="75" width="86" height="60" rx="5" fill="#302b33"/><path d="M176 104h40v21h-40zm40 4h12v12h-12" fill="#e9d4c0"/>'],
  ['حقيبة للاستخدام اليومي', '#f1e4d6', '#aa7252', '<rect x="128" y="75" width="144" height="92" rx="22"/><path d="M174 76V58a26 26 0 0 1 52 0v18" fill="none" stroke="#81563c" stroke-width="11"/><path d="M141 103h119" stroke="#d6a385" stroke-width="4"/>'],
];
const hour = 3_600_000;
const currencies = ['YER_ADEN', 'YER_SANAA', 'SAR', 'USD'];

async function sampleImages(uploads, sharp) {
  await mkdir(uploads, { recursive: true });
  return Promise.all(examples.map(async ([, background, color, shape], index) => {
    const base = `public-nat005-v1-${index}`;
    const image = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="210" viewBox="0 0 400 210">
      <defs><radialGradient id="bg"><stop stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="${background}"/></radialGradient></defs>
      <path fill="url(#bg)" d="M0 0h400v210H0z"/><ellipse cx="201" cy="173" rx="111" ry="11" fill="#201820" opacity=".14"/>
      <g fill="${color}">${shape}</g></svg>`);
    await Promise.all([[base + '.webp', 400], [base + '.thumb.webp', 256]].map(([name, width]) =>
      sharp(image).resize({ width }).webp({ quality: 82 }).toFile(path.join(uploads, name))));
    return base + '.webp';
  }));
}

export async function seedMarketplace(db, { sharp, uploads, Decimal128 }) {
  if (db.databaseName !== 'souqak_nat_004b' || path.basename(uploads) !== 'uploads') {
    throw new Error('Marketplace fixtures require the isolated development database and uploads directory.');
  }
  const image = await sampleImages(uploads, sharp);
  const now = Date.now();
  const after = (amount) => new Date(now + amount);
  const upsert = (collection, filter, fields) => db.collection(collection).findOneAndUpdate(filter, {
    $set: fields, $setOnInsert: { createdAt: new Date() },
  }, { upsert: true, returnDocument: 'after' });

  const categories = await Promise.all(categoryNames.map(([slug, name], index) =>
    upsert('categories', { slug }, { name, parentId: null, status: 'active', sortOrder: index - 20 })));
  const governorate = await upsert('governorates', { slug: 'nat005-aden' }, { name: 'عدن', isActive: true });
  const city = await upsert('cities', { slug: 'nat005-crater' }, { name: 'كريتر', governorateId: governorate._id, isActive: true });
  const plan = await upsert('plans', { name: 'Nat005 Store Features' }, {
    type: 'store', durationInDays: 30, isActive: true, features: { discounts: true, inventory: true, delivery: true },
  });
  const stores = [];
  for (let i = 0; i < 16; i++) {
    const email = `nat005-only-owner-${i}@example.invalid`;
    const user = await upsert('users', { email }, {
      name: `Nat005 Fixture Owner ${i}`, role: 'seller', password: 'fixture-account-sign-in-disabled-by-design',
      verificationStatus: 'verified', verificationExpiryDate: after(i === 14 ? -hour : 24 * hour), isVerifiedSeller: true,
    });
    const store = await upsert('storeprofiles', { slug: `nat005-store-${i}` }, {
      userId: user._id, storeName: i === 14 ? 'متجر انتهى توثيقه' : i === 15 ? 'متجر اشتراكه منتهٍ'
        : `${['بيت الأثاث', 'لمسة رقمية', 'ركن التصوير', 'أدوات المنزل'][i % 4]} · ${i + 1}`,
      storeType: 'store', status: 'active', businessActivity: 'تجارة التجزئة',
      logo: image[i % image.length], description: 'متجر اصطناعي لاختبار اكتشاف المتاجر والكتالوج.',
    });
    await upsert('storesubscriptions', { storeId: store._id }, {
      userId: user._id, planId: plan._id, status: 'active', endDate: after(i === 15 ? -hour : 24 * hour),
    });
    stores.push(store);
  }

  const operations = Array.from({ length: 360 }, (_, i) => {
    const example = i % image.length;
    const store = i % 5 === 0 ? stores[(i / 5) % 14] : null;
    const price = (i < 12 ? [52000, 1500000, 68000, 78000, 38000, 9000][example] : 10000 + i * 350);
    return { updateOne: {
      filter: { nat005Fixture: i },
      update: { $set: {
        title: i < 6 ? examples[example][0] : `${examples[example][0]} · ${i + 1}`,
        description: 'إعلان اصطناعي لاختبار عرض السوق وقراءة التفاصيل.',
        price: i === 7 ? 0 : i % 4 > 1 ? Math.round(price / 200) : price,
        currency: currencies[i % currencies.length], images: i === 8 ? [] : [image[example]],
        adType: i % 13 === 0 && i > 0 ? 'order' : 'sell', condition: ['new', 'like_new', 'used'][i % 3],
        categoryId: categories[example]._id, userId: stores[0].userId, storeProfileId: store?._id ?? null,
        governorateId: governorate._id, cityId: city._id,
        status: 'approved', isVisible: true, isAvailable: i !== 10, isAvailableForDelivery: Boolean(store),
        featured: i % 17 === 0, featuredUntil: after(24 * hour),
        inventoryEnabled: Boolean(store), stockQuantity: i === 10 ? 0 : 3 + i % 8,
        discountEnabled: Boolean(store) && i !== 10, discountType: 'percentage', discountValue: 15,
        priceOnContact: i === 7, expiresAt: after(24 * hour),
        isArchived: false, sold: false, isDeleted: false, publishedAt: after(-i * 1800),
      }, $setOnInsert: { createdAt: after(-i * 1800) } },
      upsert: true,
    } };
  });
  await db.collection('ads').bulkWrite(operations);

  const campaignPlan = await upsert('plans', { name: 'Nat005 Placement Fixture' }, {
    type: 'featured', adServiceType: 'placement', adPositions: ['home', 'between_ads', 'category'], durationInDays: 1,
    rotationIntervalSeconds: 5, isActive: true,
  });
  for (const i of [0, 1, 32, 78]) {
    const ad = await db.collection('ads').findOne({ nat005Fixture: i });
    await upsert('purchaserequests', { nat005Placement: i }, {
      user: stores[0].userId, plan: campaignPlan._id, product: ad._id, status: 'Approved',
      campaign: { serviceType: 'placement', isActive: true, positions: ['home', 'between_ads', 'category'],
        activatedAt: after(-hour + i), startsAt: after(i === 78 ? hour : -hour), endsAt: after(i === 32 ? -10 : 2 * hour),
        rotationIntervalSeconds: 5 },
    });
  }
  for (const [index, [title, remaining, status]] of [
    ['مزاد طاولة خشب للجلسات', 2 * hour, 'live'],
    ['مزاد طقم جلوس منزلي', 11 * hour, 'live'],
    ['مزاد مكتب خارج نافذة اليوم', 30 * hour, 'live'],
    ['مزاد أثاث انتهى', -hour, 'ended'],
  ].entries()) {
    await upsert('auctions', { nat005Fixture: index }, {
      title, endAt: after(remaining), startAt: after(remaining - 96 * hour),
      approvedAt: after(remaining - 96 * hour), approvedBy: stores[0].userId, ownerId: stores[0].userId,
      description: 'مزاد اصطناعي لاختبار الاكتشاف والعد التنازلي.', categoryId: categories[2]._id,
      reviewStatus: 'approved', status, durationDays: 4, currency: 'YER_ADEN',
      startingPrice: Decimal128.fromString('60000'), currentPrice: Decimal128.fromString('68000'),
      minimumIncrement: Decimal128.fromString('1000'), images: [image[2]], imageLabels: ['actual_item'],
      itemCondition: 'used', categoryDetails: { productType: 'طاولة', dimensions: '120 × 80 سم', productCondition: 'مستعمل' },
    });
  }
}
