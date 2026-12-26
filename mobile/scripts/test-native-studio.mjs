import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client.ts';

const api = createApiClient({ configuredOrigin: 'http://127.0.0.1:5000', development: true, transport: fetch });
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient, ObjectId } = require('mongoose').mongo;
const sharp = require('sharp');

test('only the eligible owner can update a studio draft at its current revision', async (t) => {
  const { password } = JSON.parse(await readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8'));
  const owner = await api.nativeLogin({ identifier: 'nat004a-owner@example.invalid', mode: 'email', password });
  const member = await api.nativeLogin({ identifier: 'Nat-Member', mode: 'identifier', password });
  const mongo = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
  const db = mongo.db();
  const store = await db.collection('storeprofiles').findOne({ slug: 'nat004a-owner-store' });
  const subscription = await db.collection('storesubscriptions').findOne({ storeId: store._id });
  const plan = new ObjectId();
  const category = new ObjectId();
  const product = new ObjectId();
  const designs = db.collection('storedesigns');
  const previous = await designs.findOne({ _id: store._id });
  let settingsChanged = false;
  const releases = [];
  let asset;
  let uploadedLogo;
  t.after(async () => {
    try {
      if (previous) await designs.replaceOne({ _id: store._id }, previous, { upsert: true });
      else await designs.deleteOne({ _id: store._id });
      await db.collection('storedesignreleases').deleteMany({ _id: { $in: releases } });
      if (asset) {
        const media = await db.collection('storedesignmedias').findOneAndDelete({ _id: new ObjectId(asset), storeId: store._id });
        for (const name of Object.values(media?.variants ?? {})) {
          if (/^public-[a-f\d-]+(?:\.(?:med|thumb))?\.webp$/i.test(name)) {
            await rm(new URL(`../../backend/private_uploads/store-design/${store._id}/${name}`, import.meta.url), { force: true });
          }
        }
      }
      await db.collection('storesubscriptions').updateOne({ _id: subscription._id }, { $set: { planId: subscription.planId } });
      await db.collection('plans').deleteOne({ _id: plan });
      await db.collection('ads').deleteOne({ _id: product });
      await db.collection('categories').deleteOne({ _id: category });
      await db.collection('storeprofiles').updateOne({ _id: store._id }, { $pull: { selectedCategories: category } });
      if (settingsChanged) {
        const keys = ['description', 'governorateId', 'cityId', 'customCityName', 'lat', 'lng', 'phones', 'phone', 'whatsapp', 'social', 'logo', 'cover', 'bankAccounts', 'primaryColor'];
        const set = Object.fromEntries(keys.filter((key) => store[key] !== undefined).map((key) => [key, store[key]]));
        const unset = Object.fromEntries(keys.filter((key) => store[key] === undefined).map((key) => [key, '']));
        await db.collection('storeprofiles').updateOne({ _id: store._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
      }
      if (/^uploads\/[\w.-]+$/.test(uploadedLogo ?? '')) {
        for (const path of [uploadedLogo, uploadedLogo.replace(/\.[^.]+$/, '.med.webp'), uploadedLogo.replace(/\.[^.]+$/, '.thumb.webp')]) {
          await rm(new URL(`../.expo/nat-003/server/${path}`, import.meta.url), { force: true });
        }
      }
    } finally { await mongo.close(); }
  });
  await db.collection('plans').insertOne({ _id: plan, type: 'store', features: { customization: true, advancedCustomization: true } });
  await db.collection('storesubscriptions').updateOne({ _id: subscription._id }, { $set: { planId: plan } });
  const id = String(store._id);
  await db.collection('categories').insertOne({ _id: category, slug: `studio-fixture-${category}`, name: 'Fixture Studio Category', status: 'active' });
  await db.collection('storeprofiles').updateOne({ _id: store._id }, { $addToSet: { selectedCategories: category } });
  await db.collection('ads').insertOne({ _id: product, storeProfileId: store._id, userId: store.userId, categoryId: category,
    title: 'Fixture Studio Product', status: 'approved', isDeleted: false, price: 10, currency: 'USD', images: [] });
  assert.ok((await api.ownerStoreProfile('store', owner.accessToken)).categories.some(({ id }) => id === String(category)));
  assert.ok((await api.ownerStoreProducts('store', 1, 'approved', 'Fixture Studio Product', owner.accessToken)).products.some(({ id }) => id === String(product)));
  await assert.rejects(api.studioDraft(id, member.accessToken), (error) => error.status === 404);
  const initial = await api.studioDraft(id, owner.accessToken);
  initial.draft.sections.push({ id: 'native-test-text', type: 'text', enabled: false, props: { title: 'اختبار' } });
  const saved = await api.saveStudioDraft(id, initial.revision, initial.draft, owner.accessToken);
  assert.equal(saved.revision, initial.revision + 1);
  assert.equal((await api.studioDraft(id, owner.accessToken)).draft.sections.at(-1).enabled, false);
  await assert.rejects(api.saveStudioDraft(id, initial.revision, initial.draft, owner.accessToken), (error) => error.status === 409);
  releases.push(`${id}:native-publish-${saved.revision}`);
  assert.equal(await api.publishStudioDraft(id, saved.revision, owner.accessToken), saved.revision + 1);
  assert.equal(await api.publishStudioDraft(id, saved.revision, owner.accessToken), saved.revision + 1);
  assert.equal(await db.collection('storedesignreleases').countDocuments({ _id: releases[0] }), 1);
  const form = new FormData();
  const jpeg = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#70528b' } }).jpeg().toBuffer();
  form.append('image', new Blob([jpeg], { type: 'image/jpeg' }), 'test-studio.jpg');
  asset = await api.uploadStudioMedia(id, form, owner.accessToken);
  assert.ok((await api.studioMedia(id, null, owner.accessToken)).items.some((item) => item.id === asset));
  assert.match(await api.studioImage(id, asset, 'thumb', owner.accessToken), /^data:image\/webp;base64,/);
  await assert.rejects(api.studioImage(id, asset, 'thumb', member.accessToken), (error) => error.status === 404);
  const next = await api.studioDraft(id, owner.accessToken);
  next.draft.theme = { primaryColor: '#123456', secondaryColor: '#321', pageBackgroundColor: '#abc', storeInfoBackgroundColor: '#def',
    sectionBackgroundColor: '#789', productCardBackgroundColor: '#456', cardStyle: 'soft', spacing: 'spacious' };
  next.draft.sections.push({ id: 'native-test-image', type: 'image', enabled: true, props: { image: asset } });
  next.draft.sections.push({ id: 'native-test-slides', type: 'slideshow', enabled: true, props: {
    autoplay: true, intervalMs: 9000, slides: [{ title: 'First', image: asset, alt: 'Fixture', buttonTarget: 'products' }, { title: 'Second' }],
  } });
  next.draft.sections.push({ id: 'native-test-story', type: 'story', enabled: true, props: { images: [asset] } });
  next.draft.sections.push({ id: 'native-test-category', type: 'categories', enabled: true, props: { items: [{ categoryId: String(category), image: asset, alt: 'Fixture' }] } });
  next.draft.sections.push({ id: 'native-test-products', type: 'productCollection', enabled: true, props: { productIds: [String(product)], source: 'manual' } });
  const preview = await api.previewStudio(id, next.draft, owner.accessToken);
  for (const [key, value] of Object.entries(next.draft.theme)) assert.equal(preview.view[key], value);
  assert.equal(preview.view.sections.find((item) => item.id === 'native-test-image')?.props.image,
    `store-design-preview/${id}/${asset}/med`);
  assert.deepEqual(preview.view.sections.find((item) => item.id === 'native-test-story')?.props.images, [`store-design-preview/${id}/${asset}/med`]);
  assert.equal(preview.view.sections.find((item) => item.id === 'native-test-slides')?.props.slides[0].image, `store-design-preview/${id}/${asset}/med`);
  assert.equal(preview.view.sections.find((item) => item.id === 'native-test-category')?.props.items[0].image, `store-design-preview/${id}/${asset}/med`);
  assert.deepEqual(preview.view.sections.find((item) => item.id === 'native-test-products')?.props.productIds, [String(product)]);
  const edited = await api.saveStudioDraft(id, next.revision, next.draft, owner.accessToken);
  assert.equal(edited.draft.sections.find((item) => item.id === 'native-test-slides').props.intervalMs, 9000);
  releases.push(`${id}:native-publish-${edited.revision}`);
  const published = await api.publishStudioDraft(id, edited.revision, owner.accessToken);
  releases.push(`${id}:native-restore-${published}`);
  await api.restoreStudioRelease(id, 'native-publish-' + saved.revision, published, owner.accessToken);
  assert.equal((await api.studioDraft(id, owner.accessToken)).releases[0].id, 'native-restore-' + published);
  await assert.rejects(api.updateOwnerStoreSettings('store', { description: 'تعديل غير مصرح' }, member.accessToken),
    (error) => error.status === 404);
  settingsChanged = true;
  const governorate = await db.collection('governorates').findOne({ slug: 'nat005-aden' });
  const city = await db.collection('cities').findOne({ slug: 'nat005-crater' });
  const changes = { description: 'وصف النشاط في اختبار Native', governorateId: String(governorate._id), cityId: String(city._id), lat: '12.8', lng: '45',
    phones: [{ type: 'phone', value: '02222333' }], whatsapp: [{ type: 'whatsapp', value: '777000123' }],
    social: { facebook: '', instagram: 'https://www.instagram.com/souqak/', tiktok: '', youtube: '', whatsappChannel: 'https://wa.me/777000123' } };
  await assert.rejects(api.updateOwnerStoreSettings('store', { ...changes, social: { ...changes.social, whatsappChannel: 'https://example.invalid' } }, owner.accessToken), { status: 400 });
  const updated = await api.updateOwnerStoreSettings('store', changes, owner.accessToken);
  assert.equal(updated.description, 'وصف النشاط في اختبار Native');
  const reloaded = await api.ownerStoreSettings('store', owner.accessToken);
  for (const [key, value] of Object.entries(changes)) assert.deepEqual(reloaded[key], value);
  const bank = { bankName: 'Fixture Bank', accountHolderName: 'Fixture Owner', accountNumber: '123456', currency: 'USD' };
  const banking = await api.updateOwnerStoreSettings('store', { bankAccounts: [bank], primaryColor: '#123456', selectedCategories: [String(category)] }, owner.accessToken);
  assert.equal(banking.bankAccounts[0].accountNumber, bank.accountNumber);
  assert.ok(banking.bankAccounts[0]._id);
  assert.equal((await api.ownerStoreSettings('store', owner.accessToken)).primaryColor, '#123456');
  const media = new FormData();
  media.append('logo', new Blob([jpeg], { type: 'image/jpeg' }), 'fixture-logo.jpg');
  uploadedLogo = (await api.updateOwnerStoreMedia('store', media, owner.accessToken)).logo;
  assert.ok(uploadedLogo);
  assert.equal((await api.ownerStoreSettings('store', owner.accessToken)).logo, uploadedLogo);
  const remove = new FormData();
  remove.append('logo', 'remove');
  assert.equal((await api.updateOwnerStoreMedia('store', remove, owner.accessToken)).logo, '');
});
