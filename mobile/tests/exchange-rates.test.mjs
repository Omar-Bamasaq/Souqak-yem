import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convertCurrency } from '../../frontend/src/utils/currencyConversion.js';
import { convertListingAmount, decodeExchangeRates, exchangeCurrencies, exchangeCurrency } from '../src/api/exchange-rates.ts';

test('native listing conversion uses the same buying and selling sides as the web', () => {
  const rates = { YER_SANAA: { buy: 500, sell: 520 }, YER_ADEN: { buy: 1750, sell: 1800 }, SAR: { buy: '3.7', sell: '3.8' } };
  const decoded = decodeExchangeRates({ exchangeRatePairs: rates });
  assert.ok(decoded.rates);
  for (const { id: from } of exchangeCurrencies) {
    for (const { id: to } of exchangeCurrencies) {
      assert.equal(convertListingAmount('123.45', from, to, decoded.rates), convertCurrency('123.45', from, to, rates));
    }
  }
  assert.equal(exchangeCurrency('YER'), 'YER_SANAA');
  assert.equal(convertListingAmount('-1', 'USD', 'SAR', decoded.rates), null);
  assert.equal(decodeExchangeRates({ exchangeRatePairs: { ...rates, SAR: { buy: 0, sell: 3.8 } } }).rates, null);
});
