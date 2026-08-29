/**
 * Shared server-side RPC client (server-only).
 *
 * Every Next.js API route / server helper that reads the chain should use
 * this client instead of creating its own `createPublicClient`. Benefits:
 *
 * 1. **HTTP batching** — viem coalesces up to 40 simultaneous JSON-RPC calls
 *    into a single HTTP round-trip (50ms flush window). A route handler that
 *    fires several reads leaves as ONE request instead of N.
 * 2. **One shared connection pool** — no per-route client churn.
 * 3. **Fail-fast retries** — 2 attempts, 500ms delay; callers' own error
 *    handling (or SWR retries client-side) covers recovery.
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
      batch: { batchSize: 40, wait: 50 }, // coalesce up to 40 calls / 50ms
      retryCount: 2,
      retryDelay: 500,
      timeout: 15_000,
    }),
  });
  return _client;
}
