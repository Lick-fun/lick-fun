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
 * Ankr has an undocumented quirk (empirically characterized 2026-08-30 with
 * raw JSON-RPC probes): when MULTIPLE eth_getLogs calls travel in one
 * JSON-RPC batch (single HTTP request), the SUM of their block spans must be
 * ≤ 999 blocks — otherwise every getLogs after the first fails with "Block
 * range is too large" (-32062), even though each individual request is well
 * under the 1000-block cap. Verified: 2×499 OK, 2×500 fails; 3×333 OK,
 * 3×334 fails; single (unbatched) 1000-block getLogs OK. Other methods
 * (eth_call, eth_getBalance, eth_blockNumber) batch fine.
 *
 * The trades route fires BUY+SELL getLogs in parallel (Promise.all), which
 * viem's batch transport coalesces into one HTTP request → guaranteed
 * rejection → recursive bisection → 60s+ responses. With batching off, each
 * getLogs leaves as its own request and the 1000-block cap applies per
 * request as expected.
 *
 * RPC provider: Ankr Monad mainnet (migrated 2026-08-29). Ankr keys are
 * path-based (no Origin/Referer allowlist), so the same URL works from
 * browser and server — but prefer the server-only MONAD_RPC_URL so browser
 * and server traffic have independent rate budgets.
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
