import assert from 'node:assert/strict';
import test from 'node:test';
import { validMapTileTemplate } from '../src/components/mapTileTemplate.ts';

test('maps require a complete HTTPS template on a fixed host without embedded credentials', () => {
  const valid = 'https://tiles.example.invalid/{z}/{x}/{y}.png';
  assert.equal(validMapTileTemplate(valid), valid);
  for (const input of [
    undefined, valid.replace('https:', 'http:'), valid.replace('{y}', '1'),
    valid.replace('tiles.', 'user:pass@tiles.'), valid.replace('tiles.', '{x}.'),
  ]) assert.equal(validMapTileTemplate(input), undefined);
});
