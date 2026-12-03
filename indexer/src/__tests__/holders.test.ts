import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestIndexer, TestHelpers } from "envio";

test("tracks transfer-only recipients through a factory-registered token", { timeout: 20_000 }, async () => {
  const indexer = createTestIndexer();
  const [token, curve, creator, recipient, recipientOfZero] = TestHelpers.Addresses.mockAddresses;
  const zero = "0x0000000000000000000000000000000000000000";
  const transfer = (from: `0x${string}`, to: `0x${string}`, value: bigint) => ({
    contract: "LickToken" as const, event: "Transfer" as const, srcAddress: token,
    params: { from, to, value },
  });
  await indexer.process({ chains: { 143: { simulate: [
    // Factory sends the initial supply to the curve before emitting TokenCreated.
    transfer(zero, curve, 1_000n),
    { contract: "Factory", event: "TokenCreated", params: { token, curve, creator } },
    transfer(curve, recipient, 100n),
    transfer(curve, recipient, 20n),
    transfer(curve, recipientOfZero, 0n),
    transfer(recipient, zero, 5n),
  ] } } });
  const tokenAddress = token.toLowerCase();
  const holderAddress = recipient.toLowerCase();
  const expected = [curve.toLowerCase(), holderAddress].sort().map(address => ({
    id: `${tokenAddress}-${address}`, tokenAddress, holderAddress: address,
  }));
  const candidates = await indexer.HolderCandidate.getAll();
  assert.deepEqual([...candidates].sort((a, b) => a.id.localeCompare(b.id)), expected);
  assert.deepEqual(await indexer.Trade.getAll(), []);
});
