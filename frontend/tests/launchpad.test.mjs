import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FOUNDER_TOKEN_ADDRESS,
  GRADUATION_THRESHOLD_MON,
  isTokenListed,
  launchpadProgress,
  launchpadStatusLine,
  listedTokens,
  raisedMon,
} from '../src/lib/launchpad.ts';

const founderToken = { id: FOUNDER_TOKEN_ADDRESS, createdAt: 1_782_537_775n };
const olderToken = { id: '0x801a16813823559fb3825e1076bd2a252bd18c09', createdAt: 1_782_600_000n };
const newerToken = { id: '0x46c26ca65f0b3e54c300f819cc73351141152d4a', createdAt: 1_790_000_000n };

const closedFounder = { ...founderToken, graduated: false, graduatedAt: null };
const openFounder = { ...founderToken, graduated: true, graduatedAt: 1_785_000_000n };

test('before graduation only the founder token is listed', () => {
  const tokens = [founderToken, olderToken, newerToken];
  assert.deepEqual(listedTokens(tokens, closedFounder), [founderToken]);
  assert.equal(isTokenListed(founderToken, closedFounder), true);
  assert.equal(isTokenListed(olderToken, closedFounder), false);
});

test('the founder token is listed even when its own indexer row is missing', () => {
  assert.equal(isTokenListed(founderToken, null), true);
  assert.deepEqual(listedTokens([founderToken, olderToken], null), [founderToken]);
});

test('after graduation only launches made after the pad opened are listed', () => {
  const tokens = [founderToken, olderToken, newerToken];
  assert.deepEqual(listedTokens(tokens, openFounder), [founderToken, newerToken]);
  // A token created exactly when the pad opened is not part of the new era.
  assert.equal(
    isTokenListed({ id: '0x3333333333333333333333333333333333333333', createdAt: 1_785_000_000n }, openFounder),
    false,
  );
});

test('founder token address comparison is case-insensitive', () => {
  assert.equal(
    isTokenListed({ id: FOUNDER_TOKEN_ADDRESS.toUpperCase(), createdAt: 1n }, closedFounder),
    true,
  );
});

test('progress is clamped to 100 and measured against the graduation threshold', () => {
  assert.equal(GRADUATION_THRESHOLD_MON, 100_000);
  assert.equal(launchpadProgress(0n), 0);
  assert.equal(launchpadProgress(-5n), 0);
  assert.equal(launchpadProgress(50_000n * 10n ** 18n), 50);
  assert.equal(launchpadProgress(250_000n * 10n ** 18n), 100);
  assert.equal(launchpadProgress(31_938n * 10n ** 18n), 31.9);
});

test('raised MON is floored and status line reads naturally', () => {
  assert.equal(raisedMon(31_938_900_000_000_000_000_000n), 31_938);
  assert.equal(raisedMon(0n), 0);
  assert.equal(
    launchpadStatusLine(50_000n * 10n ** 18n),
    '50.0% of the way to 100,000 MON',
  );
});
