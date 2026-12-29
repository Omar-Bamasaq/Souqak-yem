import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeStoreDesign } from '../src/api/store-design.ts';

test('storefront and preview preserve approved Studio fonts with a default for older designs', () => {
  for (const [font, expected] of [
    ['cairo', 'cairo'], ['tajawal', 'tajawal'], [undefined, 'default'], ['https://example.invalid/font', 'default'],
  ]) {
    assert.equal(decodeStoreDesign({ schemaVersion: 1, sections: [], theme: { font } }).font, expected);
  }
});
