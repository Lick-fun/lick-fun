// Keep scans bounded per request, and only advance over contiguous successful batches.
const WINDOW = 10_000n;
export const TRANSFER_LOG_BATCH_SIZE = 10;
const BATCHES_PER_REFRESH = 5;

export type TransferRecipient = { args: { to: `0x${string}`; value: bigint } };
export type CandidateCheckpoint = { throughBlock: number; addresses: string[] };
type ReadTransfers = (fromBlock: bigint, toBlock: bigint) => Promise<TransferRecipient[]>;

export async function extendHolderCheckpoint(checkpoint: CandidateCheckpoint, finalizedBlock: bigint, read: ReadTransfers) {
  let through = BigInt(checkpoint.throughBlock);
  const addresses = new Set(checkpoint.addresses);
  for (let i = 0; i < BATCHES_PER_REFRESH && through < finalizedBlock; i++) {
    const calls = [];
    let end = through;
    for (let j = 0; j < TRANSFER_LOG_BATCH_SIZE && end < finalizedBlock; j++) {
      const start = end + 1n;
      end = end + WINDOW < finalizedBlock ? end + WINDOW : finalizedBlock;
      calls.push(read(start, end));
    }
    const results = await Promise.allSettled(calls);
    if (results.some(result => result.status === "rejected")) break;
    for (const result of results) if (result.status === "fulfilled") {
      for (const { args } of result.value) {
        if (!/^0x0{40}$/i.test(args.to) && args.value > 0n) addresses.add(args.to.toLowerCase());
      }
    }
    through = end;
  }
  return { throughBlock: Number(through), addresses: [...addresses].sort() };
}

