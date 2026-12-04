import { createPublicClient, http, parseAbiItem, type Address } from "viem";
import { extendHolderCheckpoint, TRANSFER_LOG_BATCH_SIZE, type CandidateCheckpoint } from "../activity/holderCheckpoint";
import { SERVER_RPC_URL } from "./rpcClient";
import backfill from "./data/lick-holder-backfill.json";

const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const REFRESH_MS = 60_000;
const rpc = createPublicClient({ transport: http(SERVER_RPC_URL, {
  batch: { batchSize: TRANSFER_LOG_BATCH_SIZE, wait: 5 }, retryCount: 0, timeout: 15_000,
}) });

let checkpoint: CandidateCheckpoint = { throughBlock: backfill.to_block, addresses: backfill.recipients };
let refreshAfter = 0;
let pending: Promise<CandidateCheckpoint> | undefined;

export function getLickHolderCandidates() {
  if (pending) return pending;
  if (Date.now() < refreshAfter) return Promise.resolve(checkpoint);
  pending = (async () => {
    try {
      const block = await rpc.getBlock({ blockTag: "finalized", includeTransactions: false });
      checkpoint = await extendHolderCheckpoint(checkpoint, block.number, (fromBlock, toBlock) => rpc.getLogs({
        address: backfill.token as Address, event: transfer, fromBlock, toBlock, strict: true,
      }));
    } catch {
      // Retain the backfill if the public provider is unavailable. Balances
      // and supply reconciliation independently detect missing holders.
    }
    return checkpoint;
  })().finally(() => { refreshAfter = Date.now() + REFRESH_MS; pending = undefined; });
  return pending;
}
