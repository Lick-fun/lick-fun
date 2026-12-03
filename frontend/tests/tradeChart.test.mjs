import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activityStats, buildBars, chartSlots, displayMultiplier, formatQuote, formatTicks,
  movingAverage, prepareTrades, validUsd,
} from '../src/lib/chart/tradeChart.ts';

const trade = (overrides = {}) => ({
  id: '0xaaa-2', trader: '0xAbC', isBuy: true,
  amountIn: 2n * 10n ** 18n, amountOut: 10n * 10n ** 18n,
  blockNumber: 4, blockTimestamp: 1_222n, ...overrides,
});

test('uses chronological block/log order, not lexical IDs, and deduplicates', () => {
  const sell = trade({ id: '0x000-10', isBuy: false, amountIn: 20n * 10n ** 18n, amountOut: 3n * 10n ** 18n });
  const result = prepareTrades([sell, trade({ id: '0xAAA-2' }), trade(), trade({ id: 'bad', amountIn: 0n })]);
  assert.deepEqual(result.map(t => t.id), ['0xaaa-2', '0x000-10']);
  assert.deepEqual(buildBars(result, '5'), [{
    time: 1_200, open: 0.2, high: 0.2, low: 0.15, close: 0.15, buyVolume: 2, sellVolume: 3,
  }]);
});

test('uses real UTC candle buckets and a single empty slot for long gaps', () => {
  const later = trade({ id: 'x-7', blockNumber: 5, blockTimestamp: 6_054n });
  const bars = buildBars(prepareTrades([later, trade()]), '5');
  assert.deepEqual(bars.map(({ time }) => time), [1200, 6000]);
  assert.deepEqual(chartSlots(bars, '5'), [bars[0], { time: 1500 }, bars[1]]);
  assert.equal(bars[0].high, bars[0].low, 'a single trade has no invented wick');
  assert.equal(buildBars([trade()], '30S')[0].time, 1200);
  assert.equal(buildBars([trade()], '1')[0].time, 1200);
});

test('calendar buckets start Monday for weeks and on the first of actual UTC months', () => {
  const utc = (value) => Date.parse(value) / 1_000;
  const march = trade({ id: 'mar-2', blockTimestamp: BigInt(utc('2024-03-01T03:20:00Z')) });
  const january = trade({ id: 'jan-2', blockTimestamp: BigInt(utc('2024-01-31T01:22:00Z')) });
  const bars = buildBars(prepareTrades([march, january]), '1M');
  assert.deepEqual(bars.map(b => b.time), [utc('2024-01-01'), utc('2024-03-01')]);
  assert.equal(chartSlots(bars, '1M')[1].time, utc('2024-02-01'));
  assert.equal(buildBars([march], '1W')[0].time, utc('2024-02-26'));
});

test('SMA starts at the ninth real candle; gaps do not enter the average', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ({ time: 300 * (i + 1), close: i + 1 }));
  assert.deepEqual(movingAverage(bars.slice(0, 8), 9), []);
  assert.deepEqual(movingAverage(bars, 9), [{ time: 2700, value: 5 }, { time: 3000, value: 6 }]);
});

test('activity counts executed trades, dedupes wallets across sides, and respects time windows', () => {
  const past = trade({ id: 'past-1', blockTimestamp: 1199n });
  const future = trade({ id: 'future-2', blockTimestamp: 1801n });
  const sell = trade({ id: 'x-3', trader: '0xabc', isBuy: false, amountOut: 4n * 10n ** 18n });
  assert.deepEqual(activityStats([past, future, trade(), sell], 1200, 1800), {
    buys: 1, sells: 1, txns: 2, volume: 6, buyVol: 2, sellVol: 4, buyers: 1, sellers: 1, makers: 1,
  });
  assert.equal(activityStats([], 1200, 1800).txns, 0);
});

test('price and FDV are independent of currency, and missing FX cannot masquerade as USD', () => {
  assert.equal(displayMultiplier('price', 'MON', 0.02), 1);
  assert.equal(displayMultiplier('price', 'USD', 0.02), 0.02);
  assert.equal(displayMultiplier('fdv', 'MON', 0.02), 1e9);
  assert.equal(displayMultiplier('fdv', 'USD', 0.02), 20_000_000);
  for (const invalid of [undefined, Infinity, NaN, 0, -1]) assert.equal(validUsd(invalid), false);
});

test('right-axis ticks stay distinct at tiny prices and at close FDV levels', () => {
  assert.equal(formatQuote(2.8e-9, 'USD'), '$2.8e-9');
  assert.equal(formatQuote(0.00023, 'MON'), '0.00023');
  assert.equal(formatQuote(1_200_000, 'USD'), '$1.2M');
  assert.equal(formatQuote(NaN, 'USD'), '—');
  const near = [1e-10, 1.00001e-10, 1.00002e-10];
  const cap = [1_103_010, 1_103_011, 1_103_012];
  assert.equal(new Set(formatTicks(near, 'USD')).size, near.length);
  assert.equal(new Set(formatTicks(cap, 'USD')).size, cap.length);
});
