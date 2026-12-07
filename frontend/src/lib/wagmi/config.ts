"use client";

import { fallback, http } from "wagmi";
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { defineChain } from "viem";

// ─── Chain definitions ────────────────────────────────────────────────────────

const monadTestnetChain = defineChain({
  id: 10143,
  name: "Monad Testnet",
  nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_MONAD_TESTNET_RPC ||
          "https://testnet-rpc.monad.xyz",
      ],
    },
  },
  blockExplorers: {
    default: { name: "Monad Testnet Explorer", url: "https://testnet.monadexplorer.com" },
  },
  contracts: {
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    },
  },
  testnet: true,
});

const monadChain = defineChain({
  id: 143,
  name: "Monad",
  nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_MONAD_RPC || "https://rpc.monad.xyz",
      ],
    },
  },
  blockExplorers: {
    default: { name: "Monad Explorer", url: "https://monadexplorer.com" },
  },
  contracts: {
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    },
  },
});

// ─── Active chain selection ───────────────────────────────────────────────────
// Set NEXT_PUBLIC_CHAIN_ID=143 in .env.local to switch to mainnet.
// Default is 10143 (testnet) so existing dev setups are unaffected.

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 10143);
export const activeChain = chainId === 143 ? monadChain : monadTestnetChain;

// ─── WalletConnect ────────────────────────────────────────────────────────────

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

if (!projectId) {
  throw new Error(
    "NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is not set.\n" +
    "Get a free project ID at https://cloud.walletconnect.com and add it to frontend/.env.local"
  );
}

// ─── RPC request batching & fallback ──────────────────────────────────────────
// Coalesces many independent eth_call/eth_getBalance requests fired in the same
// tick (e.g. holder/holdings balanceOf multicalls, name()/symbol() resolution)
// into fewer HTTP round-trips via JSON-RPC batching. batchSize 40 / wait 50ms
// (RPC audit 2026-08-29) — up to 40 calls leave as one request with a 50ms
// flush window; imperceptible latency, dramatically fewer requests.
// Viem fallback transport ensures seamless automatic failover if the primary
// RPC hits rate limits or experiences downtime.
const transportBatchConfig = {
  batch: { batchSize: 40, wait: 50 },
  retryCount: 2,
  retryDelay: 500,
};

const testnetPrimaryRpc = process.env.NEXT_PUBLIC_MONAD_TESTNET_RPC || "https://testnet-rpc.monad.xyz";
const testnetFallbackRpc = "https://testnet-rpc.monad.xyz";

// Mainnet: NEXT_PUBLIC_MONAD_RPC (browser-safe). Public endpoints are only
// fallbacks — they rate-limit hard under load. Server-side reads use the
// separate MONAD_RPC_URL (Goldsky Edge) via lib/server/rpcClient.ts.
const mainnetPrimaryRpc = process.env.NEXT_PUBLIC_MONAD_RPC || "https://rpc.monad.xyz";
const mainnetRpcUrls = [...new Set([
  mainnetPrimaryRpc, "https://rpc.monad.xyz", "https://rpc-mainnet.monadinfra.com",
])];

export const wagmiConfig = getDefaultConfig({
  appName: "Lickfun.xyz",
  projectId,
  // Only the active chain — testnet removed from mainnet builds (P3-7)
  chains: [activeChain],
  ssr: true,
  transports: {
    [monadTestnetChain.id]:
      testnetPrimaryRpc !== testnetFallbackRpc
        ? fallback([
            http(testnetPrimaryRpc, transportBatchConfig),
            http(testnetFallbackRpc, transportBatchConfig),
          ])
        : http(testnetPrimaryRpc, transportBatchConfig),
    [monadChain.id]: fallback(mainnetRpcUrls.map((url, index) => http(url, {
      ...transportBatchConfig,
      // Public fallbacks are more reliable with single RPC calls (Multicall3
      // still combines balances in one eth_call). Fail over without long waits.
      batch: index === 0 && url !== "https://rpc.monad.xyz" ? transportBatchConfig.batch : false,
      retryCount: 0,
      timeout: 4_000,
    })), { retryCount: 0 }),
  },
});

export { monadTestnetChain as monadTestnet, monadChain as monad };
