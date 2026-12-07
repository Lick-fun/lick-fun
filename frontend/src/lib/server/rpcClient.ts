/**
 * Shared server-side RPC client (server-only).
 *
 * Every Next.js API route / server helper that reads the chain should use
 * this client instead of creating its own `createPublicClient`. Benefits:
 *
 * 1. **One shared connection pool** — no per-route client churn.
 * 2. **Fail-fast retries** — 2 attempts, 500ms delay; callers' own error
 *    handling (or SWR retries client-side) covers recovery.
 *
 * ⚠️ **JSON-RPC batching is deliberately DISABLED here** (batch: false).
 * It used to be forced by an Ankr quirk (characterized 2026-08-30 with raw
 * JSON-RPC probes): when MULTIPLE eth_getLogs calls travelled in one batch,
 * the SUM of their block spans had to be ≤ 999 blocks or every getLogs after
 * the first failed with "Block range is too large" (-32062). Verified then:
 * 2×499 OK, 2×500 fails; 3×333 OK, 3×334 fails; a single unbatched
 * 1000-block getLogs was fine.
 *
 * Batching stays off on purpose: callers (the trades route fires BUY+SELL
 * getLogs in parallel) get one HTTP request per range, so range limits and
 * rate limits are applied per call and a provider's batching behaviour can't
 * silently merge them.
 *
 * RPC provider: Goldsky Edge (server-only). It auto-splits large
 * eth_getLogs ranges, which is why the holder scanner and the trades backfill
 * can scan full history. Prefer MONAD_RPC_URL so browser and server traffic
 * have independent rate budgets and keys.
 *
 * NOTE: lives under lib/server/ and is only imported from server code
 * (API routes / server helpers) — never from client components.
 */
import { createPublicClient, http, defineChain, type PublicClient } from "viem";

export const SERVER_RPC_URL =
  process.env.MONAD_RPC_URL ||
  process.env.NEXT_PUBLIC_MONAD_RPC ||
  "https://rpc.monad.xyz";

export const monadMainnet = defineChain({
  id: 143,
  name: "Monad",
  nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [SERVER_RPC_URL] } },
});

let _client: PublicClient | null = null;

export function getServerRpcClient(): PublicClient {
  if (_client) return _client;
  _client = createPublicClient({
    chain: monadMainnet,
    transport: http(SERVER_RPC_URL, {
      // batch: false — see the Ankr batched-getLogs quirk documented above.
      batch: false,
      retryCount: 2,
      retryDelay: 500,
      timeout: 15_000,
    }),
  });
  return _client;
}
