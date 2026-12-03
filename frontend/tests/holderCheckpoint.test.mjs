import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extendHolderCheckpoint } from '../src/lib/activity/holderCheckpoint.ts';

const first = '0x111111111111111111111111111111111111112a';
const second = '0x2222222222222222222222222222222222222222';
const zero = '0x0000000000000000000000000000000000000000';
const log = (to, value = 1n) => ({ args: { to, value } });

test('extends scanned history without gaps or duplicate recipients, including transfer-only wallets', async () => {
  const windows = [];
  const result = await extendHolderCheckpoint({throughBlock: 8, addresses: [first]}, 10_012n, async (from, to) => {
    windows.push([from, to]);
    return [log(first.toUpperCase()), log(second), log(zero), log('0x3333333333333333333333333333333333333333', 0n)];
  });
  assert.deepEqual(windows, [[9n, 10_008n], [10_009n, 10_012n]]);
  assert.deepEqual(result, {throughBlock: 10_012, addresses: [first, second]});
});

test('an RPC failure does not skip any blocks or discard prior candidates', async () => {
  const checkpoint = {throughBlock: 10, addresses:[first]};
  const result = await extendHolderCheckpoint(checkpoint, 110_010n, async (from) => {
    if (from === 100_011n) throw new Error('rate limit');
    return [log(second)];
  });
  assert.deepEqual(result, {throughBlock: 100_010, addresses:[first, second]});
});

test('catch-up work is bounded and resumes at the next block', async () => {
  const since = {throughBlock: 10, addresses:[first]};
  const checkpoint = await extendHolderCheckpoint(since, 1_000_010n, async () => []);
  assert.equal(checkpoint.throughBlock, 500_010);
  assert.deepEqual(await extendHolderCheckpoint(checkpoint, 1_000_010n, async () => []),
    {throughBlock: 1_000_010, addresses:[first]});
});
