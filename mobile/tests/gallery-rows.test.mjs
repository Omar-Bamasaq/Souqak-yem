import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { galleryRows } from '../src/features/marketplace/gallery-rows.ts';

test('gallery keeps result order and leaves guides, administrative campaigns and sponsorship in their original sequence', () => {
  const guide = { key: 'guide', searchGuide: true };
  const sponsored = { key: 'sponsored:first', position: 'category' };
  const campaign = { key: 'promo:secure', promo: 'secure' };
  const ads = ['a', 'b', 'c', 'd', 'e'].map(ad => Object.freeze({ key: ad, ad }));
  const rows = Object.freeze([ads[0], guide, ads[1], ads[2], sponsored, ads[3], campaign, ads[4]]);
  const grouped = galleryRows(rows);
  deepStrictEqual(grouped, [
    { key: 'gallery:a', pair: ['a'] }, guide,
    { key: 'gallery:b', pair: ['b', 'c'] }, sponsored,
    { key: 'gallery:d', pair: ['d'] }, campaign, { key: 'gallery:e', pair: ['e'] },
  ]);
  strictEqual(grouped[1], guide);
  strictEqual(grouped[3], sponsored);
  strictEqual(grouped[5], campaign);
});
