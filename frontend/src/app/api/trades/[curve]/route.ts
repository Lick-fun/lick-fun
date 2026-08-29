/**
 * /api/trades/[curve]
 *
 * Server-side API route that fetches CurveBuy + CurveSell logs directly via
 * the Alchemy RPC (viem publicClient.getLogs). This supplements the Envio
 * indexer — any trades the indexer missed will still appear in the token
 * page trade table.
 *
 * Previously this route queried Envio's HyperSync HTTP API to work around
 * Alchemy's free-tier 10-block eth_getLogs range limit. Now that the project
 * runs on Alchemy's Pay-As-You-Go plan (unlimited block range on Monad
 * Mainnet), we query Alchemy directly and no longer need a separate service
 * or API token for this route.
 *
 * Query params:
 *   tokenId   – lowercase token address (for Trade.token_id)
 *   fromBlock – first block to scan (defaults to contract deploy block)
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { parseAbiItem } from "viem";
import { getServerRpcClient } from "@/lib/server/rpcClient";

/* ── Event definitions ──────────────────────────────────────────────────── */

const BUY_EVENT = parseAbiItem(
  "event CurveBuy(address indexed buyer, address indexed token, uint256 amountIn, uint256 amountOut)"
);
const SELL_EVENT = parseAbiItem(
  "event CurveSell(address indexed seller, address indexed token, uint256 amountIn, uint256 amountOut)"
);

/* ── Constants ──────────────────────────────────────────────────────────── */

/** Maximum total block lookback regardless of fromBlock param.
 *  At Ankr's 1000-block getLogs cap, each 1k window = 2 requests (buy+sell).
 *  5k blocks = 10 requests ≈ 9s worst case. The indexer is the primary
 *  source; this route only supplements recent gaps. (Was 200k → 50k → 5k:
 *  even 50k meant 100 sequential requests ≈ 35-90s per hit, which piled up
 *  on Railway under concurrent crawlers and contributed to deploy churn.) */
const MAX_LOOKBACK = 5_000n;
/** Hard cap on explicit fromBlock ranges too — a caller passing the deploy
 *  block would otherwise trigger a 16M-block scan (~16k requests). */
const MAX_SCAN_SPAN = 5_000n;
/** Fallback start block: Monad mainnet contract deploy block. */
const MONAD_DEPLOY_BLOCK = 83_961_211n;
/**
 * Largest single getLogs window we try before bisecting (RPC audit 2026-08-29;
 * re-tuned for Ankr 2026-08-29: Ankr caps eth_getLogs at exactly 1000 blocks
 * on Monad mainnet — verified empirically, holds on PAYG too).
 */
const MAX_LOG_CHUNK = 1_000n;
/** Floor for adaptive bisection — must be BELOW the RPC's range cap (1000),
 * otherwise bisection gives up before reaching a valid window size. */
const MIN_LOG_CHUNK = 100n;

/**
 * Shared batched server RPC client (lib/server/rpcClient.ts).
 *
 * RPC provider: Ankr Monad mainnet (migrated 2026-08-29). Ankr keys are
 * path-based (no Origin/Referer allowlist), so the same URL works from
 * browser and server — but MONAD_RPC_URL keeps server traffic on its own
 * rate budget, independent of the browser key.
 */
const publicClient = getServerRpcClient();

/**
 * In-flight dedup: concurrent requests for the same curve+range share one
 * scan instead of each spawning 10+ sequential RPC requests. Also acts as a
 * crude concurrency guard against crawler pile-ups.
 */
const inFlight = new Map<string, Promise<unknown>>();

function dedup<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

/**
 * Fetch CurveBuy/CurveSell logs for a curve address in [fromBlock, toBlock],
 * chunking the range defensively to avoid oversized single requests.
 */
/**
 * Fetch CurveBuy/CurveSell logs for a curve address in [fromBlock, toBlock].
 *
 * Adaptive bisection (RPC audit 2026-08-29): walk the range in MAX_LOG_CHUNK
 * windows; if the RPC rejects a window (range cap / rate limit), bisect it
 * and retry both halves down to MIN_LOG_CHUNK. Never trust one big window —
 * a single oversized getLogs call fails the whole query with no data.
 */
async function fetchLogsInRange(
  address: `0x${string}`,
  event: typeof BUY_EVENT | typeof SELL_EVENT,
  fromBlock: bigint,
  toBlock: bigint
): Promise<Awaited<ReturnType<typeof publicClient.getLogs>>> {
  if (fromBlock > toBlock) return [];
  try {
    return await publicClient.getLogs({ address, event, fromBlock, toBlock });
  } catch {
    // RPC rejected the range → bisect and retry both halves
    const span = toBlock - fromBlock;
    if (span <= MIN_LOG_CHUNK) return [];
    const mid = fromBlock + span / 2n;
    const [left, right] = await Promise.all([
      fetchLogsInRange(address, event, fromBlock, mid),
      fetchLogsInRange(address, event, mid + 1n, toBlock),
    ]);
    return [...left, ...right];
  }
}

async function getTradeLogs(
  curveAddr: `0x${string}`,
  fromBlock: bigint,
  toBlock: bigint
) {
  const buys: Awaited<ReturnType<typeof publicClient.getLogs>> = [];
  const sells: Awaited<ReturnType<typeof publicClient.getLogs>> = [];

  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const end = cursor + MAX_LOG_CHUNK > toBlock ? toBlock : cursor + MAX_LOG_CHUNK;

    const [buyLogs, sellLogs] = await Promise.all([
      fetchLogsInRange(curveAddr, BUY_EVENT, cursor, end),
      fetchLogsInRange(curveAddr, SELL_EVENT, cursor, end),
    ]);

    buys.push(...buyLogs);
    sells.push(...sellLogs);
    cursor = end + 1n;
  }

  return { buys, sells };
}

/** Fetch block timestamps for a set of unique block numbers. */
async function getBlockTimestamps(
  blockNumbers: Set<bigint>
): Promise<Map<number, number>> {
  const timestamps = new Map<number, number>();
  await Promise.all(
    Array.from(blockNumbers).map(async (blockNumber) => {
      try {
        const block = await publicClient.getBlock({ blockNumber });
        timestamps.set(Number(blockNumber), Number(block.timestamp));
      } catch {
        // leave unset — falls back to 0 downstream
      }
    })
  );
  return timestamps;
}

/* ── Route handler ──────────────────────────────────────────────────────── */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ curve: string }> }
) {
  try {
    const { curve } = await params;
    const tokenId = req.nextUrl.searchParams.get("tokenId") ?? "";
    const fromBlockParam = req.nextUrl.searchParams.get("fromBlock");

    const latestBlock = await publicClient.getBlockNumber();

    // Determine fromBlock.
    // When the caller supplies an explicit startBlock (the token's deploy block),
    // use it directly so we scan the full history — Alchemy PAYG has no
    // block-range limit on Monad Mainnet, so this is safe.
    // Only fall back to the MAX_LOOKBACK window when no startBlock was given, to
    // avoid scanning the entire chain history for tokens with no known deploy block.
    const requestedFrom = fromBlockParam
      ? BigInt(fromBlockParam)
      : MONAD_DEPLOY_BLOCK;

    // Cap the scan span regardless of what the caller asked for — a caller
    // passing the deploy block would otherwise trigger a 16M-block scan.
    let fromBlockBig = fromBlockParam
      ? requestedFrom                            // explicit startBlock → use as-is
      : latestBlock > MAX_LOOKBACK               // no startBlock → recent-window fallback
        ? latestBlock - MAX_LOOKBACK
        : MONAD_DEPLOY_BLOCK;
    if (latestBlock - fromBlockBig > MAX_SCAN_SPAN) {
      fromBlockBig = latestBlock - MAX_SCAN_SPAN;
    }

    const fromBlock = fromBlockBig;
    const curveAddr = curve.toLowerCase() as `0x${string}`;

    // Fetch all buy/sell logs (chunked + deduped across concurrent hits)
    const { buys, sells } = await dedup(
      `trades:${curveAddr}:${fromBlock}:${latestBlock}`,
      () => getTradeLogs(curveAddr, fromBlock, latestBlock)
    );

    // Collect unique block numbers to resolve timestamps
    const blockNumbers = new Set<bigint>();
    for (const log of [...buys, ...sells]) {
      if (log.blockNumber != null) blockNumbers.add(log.blockNumber);
    }
    const blockTimestamps = await getBlockTimestamps(blockNumbers);

    // Build serialised trade objects (bigints → strings for JSON transport)
    const buyTrades = buys.map((log) => {
      const args = (log as unknown as { args: Record<string, unknown> }).args as {
        buyer?: `0x${string}`;
        token?: `0x${string}`;
        amountIn?: bigint;
        amountOut?: bigint;
      };

      return {
        id: `${log.transactionHash!.toLowerCase()}-${log.logIndex}`,
        token_id: tokenId.toLowerCase() || args.token?.toLowerCase() || "",
        trader: args.buyer?.toLowerCase() ?? "",
        isBuy: true,
        amountIn: (args.amountIn ?? 0n).toString(),
        amountOut: (args.amountOut ?? 0n).toString(),
        blockNumber: Number(log.blockNumber),
        blockTimestamp: (
          blockTimestamps.get(Number(log.blockNumber)) ?? 0
        ).toString(),
        penaltyBps: 0,
      };
    });

    const sellTrades = sells.map((log) => {
      const args = (log as unknown as { args: Record<string, unknown> }).args as {
        seller?: `0x${string}`;
        token?: `0x${string}`;
        amountIn?: bigint;
        amountOut?: bigint;
      };

      return {
        id: `${log.transactionHash!.toLowerCase()}-${log.logIndex}`,
        token_id: tokenId.toLowerCase() || args.token?.toLowerCase() || "",
        trader: args.seller?.toLowerCase() ?? "",
        isBuy: false,
        amountIn: (args.amountIn ?? 0n).toString(),
        amountOut: (args.amountOut ?? 0n).toString(),
        blockNumber: Number(log.blockNumber),
        blockTimestamp: (
          blockTimestamps.get(Number(log.blockNumber)) ?? 0
        ).toString(),
        penaltyBps: 0,
      };
    });

    const trades = [...buyTrades, ...sellTrades].sort(
      (a, b) => b.blockNumber - a.blockNumber
    );

    return NextResponse.json({
      trades,
      meta: {
        fromBlock: fromBlock.toString(),
        toBlock: latestBlock.toString(),
        buyCount: buyTrades.length,
        sellCount: sellTrades.length,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/trades] unhandled error:", message);
    return NextResponse.json(
      { trades: [], error: message },
      { status: 500 }
    );
  }
}
