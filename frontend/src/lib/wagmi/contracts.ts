"use client";

import { useMemo } from "react";
import { useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { type Abi } from "viem";

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Contract Addresses (from env)                                                    */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const FACTORY_ADDRESS = (process.env.NEXT_PUBLIC_FACTORY_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const PREDICTION_MARKET_ADDRESS = (process.env.NEXT_PUBLIC_PREDICTION_MARKET_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const GRADUATION_ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_GRADUATION_ROUTER_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const DEX_FACTORY_ADDRESS = (process.env.NEXT_PUBLIC_DEX_FACTORY_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const WMON_ADDRESS = (process.env.NEXT_PUBLIC_WMON_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const LICK_ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_LICK_ROUTER_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const PREDICTION_MARKET_DEPLOYED = PREDICTION_MARKET_ADDRESS !== ZERO_ADDRESS;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Factory ABI (mainnet version)                                           */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const FactoryABI = [
  {
    type: "function",
    name: "createToken",
    inputs: [
      { name: "name", type: "string", internalType: "string" },
      { name: "symbol", type: "string", internalType: "string" },
      { name: "creator", type: "address", internalType: "address" },
      { name: "startTime", type: "uint256", internalType: "uint256" },
    ],
    outputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "curve", type: "address", internalType: "address" },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "createTokenWithPreset",
    inputs: [
      { name: "name", type: "string", internalType: "string" },
      { name: "symbol", type: "string", internalType: "string" },
      { name: "creator", type: "address", internalType: "address" },
      { name: "startTime", type: "uint256", internalType: "uint256" },
      { name: "preset", type: "uint8", internalType: "uint8" },
    ],
    outputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "curve", type: "address", internalType: "address" },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "createTokenWithCustomConfig",
    inputs: [
      { name: "name", type: "string", internalType: "string" },
      { name: "symbol", type: "string", internalType: "string" },
      { name: "creatorAddress", type: "address", internalType: "address" },
      { name: "startTime", type: "uint256", internalType: "uint256" },
      { name: "creatorShareBps", type: "uint256", internalType: "uint256" },
      { name: "lpSupportBps", type: "uint256", internalType: "uint256" },
      { name: "buybackBurnBps", type: "uint256", internalType: "uint256" },
      { name: "giftBps", type: "uint256", internalType: "uint256" },
      { name: "giftRecipient", type: "address", internalType: "address" },
    ],
    outputs: [
      { name: "tokenAddr", type: "address", internalType: "address" },
      { name: "curveAddr", type: "address", internalType: "address" },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "protocolFeeReceiver",
    inputs: [],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
  {
    type: "event",
    name: "TokenCreated",
    inputs: [
      { name: "token", type: "address", indexed: true },
      { name: "curve", type: "address", indexed: true },
      { name: "creator", type: "address", indexed: true },
    ],
  },
] as const satisfies Abi;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* FeeRouter ABI (for setCustomConfig after token creation)                         */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const FeeRouterABI = [
  {
    type: "function",
    name: "setCustomConfig",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      {
        name: "config",
        type: "tuple",
        internalType: "struct FeeRouter.FeeConfig",
        components: [
          { name: "creatorShareBps", type: "uint256", internalType: "uint256" },
          { name: "lpSupportBps", type: "uint256", internalType: "uint256" },
          { name: "buybackBurnBps", type: "uint256", internalType: "uint256" },
          { name: "giftBps", type: "uint256", internalType: "uint256" },
          { name: "giftRecipient", type: "address", internalType: "address" },
          { name: "creator", type: "address", internalType: "address" },
          { name: "initialized", type: "bool", internalType: "bool" },
        ],
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "tokenFeeConfigs",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [
      { name: "creatorShareBps", type: "uint256", internalType: "uint256" },
      { name: "lpSupportBps", type: "uint256", internalType: "uint256" },
      { name: "buybackBurnBps", type: "uint256", internalType: "uint256" },
      { name: "giftBps", type: "uint256", internalType: "uint256" },
      { name: "giftRecipient", type: "address", internalType: "address" },
      { name: "creator", type: "address", internalType: "address" },
      { name: "initialized", type: "bool", internalType: "bool" },
    ],
    stateMutability: "view",
  },
] as const satisfies Abi;

export const FEE_ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_FEE_ROUTER_ADDRESS || "0x0000000000000000000000000000000000000000") as `0x${string}`;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* BondingCurve ABI (minimal — only what the frontend needs)                        */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const BondingCurveABI = [
  {
    type: "function",
    name: "buy",
    inputs: [{ name: "minTokensOut", type: "uint256", internalType: "uint256" }],
    outputs: [{ name: "tokensOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "sell",
    inputs: [
      { name: "tokensIn", type: "uint256", internalType: "uint256" },
      { name: "minMonOut", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "monOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "getAmountOut",
    inputs: [
      { name: "amountIn", type: "uint256", internalType: "uint256" },
      { name: "isBuy", type: "bool", internalType: "bool" },
    ],
    outputs: [{ name: "amountOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getProgress",
    inputs: [],
    outputs: [{ name: "progressInBps", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "realMon",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "soldTokens",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "graduated",
    inputs: [],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "creator",
    inputs: [],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "token",
    inputs: [],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "VIRTUAL_MON",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "VIRTUAL_TOKENS",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "GRADUATION_THRESHOLD",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAntiSnipingPenaltyBps",
    inputs: [],
    outputs: [{ name: "penaltyBps", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
] as const satisfies Abi;

export const PredictionMarketABI = [
  {
    type: "function",
    name: "createMarket",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "curve", type: "address", internalType: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "betYes",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "betNo",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "resolveMarket",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimWinnings",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "sweepProtocolFee",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "refundOneSidedMarket",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "withdrawRefund",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "getOdds",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [
      { name: "yesOdds", type: "uint256", internalType: "uint256" },
      { name: "noOdds", type: "uint256", internalType: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "markets",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "curve", type: "address", internalType: "address" },
      { name: "totalYesMON", type: "uint256", internalType: "uint256" },
      { name: "totalNoMON", type: "uint256", internalType: "uint256" },
      { name: "resolved", type: "bool", internalType: "bool" },
      { name: "outcome", type: "bool", internalType: "bool" },
      { name: "cancelled", type: "bool", internalType: "bool" },
      { name: "closeTime", type: "uint256", internalType: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "yesBets",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "bettor", type: "address", internalType: "address" },
    ],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "noBets",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "bettor", type: "address", internalType: "address" },
    ],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "winningsClaimed",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "claimant", type: "address", internalType: "address" },
    ],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "feeSwept",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
  {
    type: "event",
    name: "MarketCreated",
    inputs: [
      { name: "token", type: "address", indexed: true },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "BetPlaced",
    inputs: [
      { name: "token", type: "address", indexed: true },
      { name: "bettor", type: "address", indexed: true },
      { name: "isYes", type: "bool", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "MarketResolved",
    inputs: [
      { name: "token", type: "address", indexed: true },
      { name: "outcome", type: "bool", indexed: false },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "WinningsClaimed",
    inputs: [
      { name: "token", type: "address", indexed: true },
      { name: "claimant", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
    anonymous: false,
  },
] as const satisfies Abi;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Price Calculation Helpers (off-chain mirror of BondingCurve math)                */
/* ──────────────────────────────────────────────────────────────────────────────── */

const VIRTUAL_MON = 80_000n * 10n ** 18n;
const VIRTUAL_TOKENS = 477_000_000n * 10n ** 18n;
const K = VIRTUAL_MON * VIRTUAL_TOKENS;
const BPS_DENOMINATOR = 10_000n;
const PROTOCOL_FEE_BPS = 100n;
const CREATOR_FEE_BPS = 100n;

export function getTokenPrice(
  realMon: bigint,
  soldTokens: bigint
): { monPerToken: number; marketCapMon: number } {
  const reserveTokens = VIRTUAL_TOKENS - soldTokens;
  if (reserveTokens <= 0n) return { monPerToken: 0, marketCapMon: 0 };
  const reserveMon = VIRTUAL_MON + realMon;
  // AMM spot price: reserveMon and reserveTokens are both in wei (1e18),
  // so their ratio gives MON per token directly (units cancel).
  const monPerToken = Number(reserveMon) / Number(reserveTokens);
  const totalSupply = 1_000_000_000; // 1 billion tokens
  const marketCapMon = monPerToken * totalSupply;
  return { monPerToken, marketCapMon };
}

export function formatMon(wei: bigint): string {
  const num = Number(wei) / 1e18;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K MON`;
  return `${num.toFixed(2)} MON`;
}

export function formatTokens(wei: bigint): string {
  const num = Number(wei) / 1e18;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toFixed(0);
}

export function getGraduationProgress(realMon: bigint): number {
  const threshold = 100_000n * 10n ** 18n;
  if (realMon >= threshold) return 100;
  return Number((realMon * 10000n) / threshold) / 100;
}

/**
 * Estimate tokens received for a dev pre-buy on a freshly deployed curve.
 * Mirrors the on-chain `BondingCurve.buy()` math for the FIRST buy:
 *  - 0 anti-sniping penalty (initialBuyExecuted == false)
 *  - 1% protocol fee + 1% creator fee deducted from msg.value
 *  - CPMM: tokensOut = VIRTUAL_TOKENS − k / (VIRTUAL_MON + netAmountIn)
 * Assumes the curve starts at realMon=0, soldTokens=0.
 */
export function estimateDevBuyTokens(monAmountWei: bigint): bigint {
  if (monAmountWei <= 0n) return 0n;
  const protocolFee = (monAmountWei * PROTOCOL_FEE_BPS) / BPS_DENOMINATOR;
  const creatorFee = (monAmountWei * CREATOR_FEE_BPS) / BPS_DENOMINATOR;
  const netAmountIn = monAmountWei - protocolFee - creatorFee;
  const denominator = VIRTUAL_MON + netAmountIn;
  if (denominator <= 0n) return 0n;
  const newSold = K / denominator;
  const tokensOut = VIRTUAL_TOKENS - newSold;
  return tokensOut;
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* React Hooks                                                                      */
/* ──────────────────────────────────────────────────────────────────────────────── */

export function useBondingCurveRead(curveAddress: `0x${string}`) {
  // ── Single multicall (RPC audit 2026-08-29) ──────────────────────────────
  // Was 8 separate useReadContract calls = 8× the requests of one multicall.
  // All 8 fields come from the same curve contract, so they batch into ONE
  // useReadContracts round-trip. VIRTUAL_MON/VIRTUAL_TOKENS are constants —
  // they never change, so they're read once and cached forever (staleTime:
  // Infinity semantics via a separate one-shot multicall below).
  const { data } = useReadContracts({
    contracts: [
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "realMon" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "soldTokens" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "graduated" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "getProgress" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "creator" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "getAntiSnipingPenaltyBps" as const,
      },
    ],
    query: {
      enabled: !!curveAddress,
      // Live curve state (realMon/soldTokens move on every trade) — poll
      // modestly; the token page's indexer-driven price updates every 8s
      // anyway, so this only needs to stay roughly in sync.
      staleTime: 15_000,
      refetchInterval: 15_000,
    },
  });

  // Constants (VIRTUAL_MON / VIRTUAL_TOKENS) never change — one-shot read,
  // cached for the session. No polling.
  const { data: constants } = useReadContracts({
    contracts: [
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "VIRTUAL_MON" as const,
      },
      {
        address: curveAddress,
        abi: BondingCurveABI,
        functionName: "VIRTUAL_TOKENS" as const,
      },
    ],
    query: {
      enabled: !!curveAddress,
      staleTime: Infinity,
      gcTime: Infinity,
    },
  });

  const realMon = data?.[0]?.result as bigint | undefined;
  const soldTokens = data?.[1]?.result as bigint | undefined;
  const graduated = data?.[2]?.result as boolean | undefined;
  const progress = data?.[3]?.result as bigint | undefined;
  const creator = data?.[4]?.result as string | undefined;
  const penaltyBps = data?.[5]?.result as bigint | undefined;
  const vMon = constants?.[0]?.result as bigint | undefined;
  const vTokens = constants?.[1]?.result as bigint | undefined;

  return {
    realMon: realMon ?? 0n,
    soldTokens: soldTokens ?? 0n,
    graduated: graduated ?? false,
    progressBps: progress ?? 0n,
    creator: creator ?? "",
    penaltyBps: penaltyBps ?? 0n,
    virtualMon: vMon ?? VIRTUAL_MON,
    virtualTokens: vTokens ?? VIRTUAL_TOKENS,
    price: getTokenPrice(realMon ?? 0n, soldTokens ?? 0n),
  };
}

export function useGetAmountOut(
  curveAddress: `0x${string}`,
  amountIn: bigint,
  isBuy: boolean
) {
  return useReadContract({
    address: curveAddress,
    abi: BondingCurveABI,
    functionName: "getAmountOut",
    args: [amountIn, isBuy],
  });
}

export function useWriteBuy(_curveAddress: `0x${string}`) {
  return useWriteContract();
}

export function useWriteSell(_curveAddress: `0x${string}`) {
  return useWriteContract();
}

export interface PredictionMarketStruct {
  token: string;
  curve: string;
  totalYesMON: bigint;
  totalNoMON: bigint;
  resolved: boolean;
  outcome: boolean;
  cancelled: boolean;
  closeTime: bigint;
}

export function usePredictionMarketRead(tokenAddress: `0x${string}`, userAddress?: `0x${string}`) {
  // ── Single multicall (RPC audit 2026-08-29) ──────────────────────────────
  // Was 5 separate useReadContract calls against the same contract = 5× the
  // requests. All 5 batch into ONE useReadContracts round-trip.
  // (Contracts array built in a typed variable — inline conditional spreads
  // break wagmi's contextual typing of the contracts tuple.)
  const contracts = useMemo(() => {
    const base = [
      {
        address: PREDICTION_MARKET_ADDRESS,
        abi: PredictionMarketABI,
        functionName: "markets" as const,
        args: [tokenAddress] as const,
      },
      {
        address: PREDICTION_MARKET_ADDRESS,
        abi: PredictionMarketABI,
        functionName: "getOdds" as const,
        args: [tokenAddress] as const,
      },
    ];
    if (!userAddress) return base;
    return [
      ...base,
      {
        address: PREDICTION_MARKET_ADDRESS,
        abi: PredictionMarketABI,
        functionName: "yesBets" as const,
        args: [tokenAddress, userAddress] as const,
      },
      {
        address: PREDICTION_MARKET_ADDRESS,
        abi: PredictionMarketABI,
        functionName: "noBets" as const,
        args: [tokenAddress, userAddress] as const,
      },
      {
        address: PREDICTION_MARKET_ADDRESS,
        abi: PredictionMarketABI,
        functionName: "winningsClaimed" as const,
        args: [tokenAddress, userAddress] as const,
      },
    ];
  }, [tokenAddress, userAddress]);

  const { data } = useReadContracts({
    contracts,
    query: {
      enabled: PREDICTION_MARKET_DEPLOYED && !!tokenAddress,
      staleTime: 15_000,
      refetchInterval: 15_000,
    },
  });

  const marketRaw = data?.[0]?.result as
    | readonly [string, string, bigint, bigint, boolean, boolean, boolean, bigint]
    | undefined;
  const odds = data?.[1]?.result as readonly [bigint, bigint] | undefined;
  const yesBet = userAddress ? (data?.[2]?.result as bigint | undefined) : undefined;
  const noBet = userAddress ? (data?.[3]?.result as bigint | undefined) : undefined;
  const claimed = userAddress ? (data?.[4]?.result as boolean | undefined) : undefined;

  // wagmi returns the struct as an array (tuple) — normalize to a typed object.
  // markets[token] == address(0) means no market exists for this token.
  const market: PredictionMarketStruct | null = marketRaw && marketRaw[0] !== "0x0000000000000000000000000000000000000000"
    ? {
        token: marketRaw[0],
        curve: marketRaw[1],
        totalYesMON: marketRaw[2],
        totalNoMON: marketRaw[3],
        resolved: marketRaw[4],
        outcome: marketRaw[5],
        cancelled: marketRaw[6],
        closeTime: marketRaw[7],
      }
    : null;

  // getOdds returns basis points (0–10000). Convert to percentages here so
  // callers don't have to remember the unit.
  const oddsRaw = odds;
  const oddsPct = oddsRaw
    ? {
        yesOdds: Number(oddsRaw[0]) / 100,
        noOdds: Number(oddsRaw[1]) / 100,
      }
    : { yesOdds: 50, noOdds: 50 };

  return {
    market,
    odds: oddsPct,
    yesBet: yesBet ?? 0n,
    noBet: noBet ?? 0n,
    claimed: claimed ?? false,
  };
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Write hooks                                                                     */
/* ──────────────────────────────────────────────────────────────────────────────── */

export function useBuyToken() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const buy = async (
    curveAddress: `0x${string}`,
    valueInWei: bigint,
    minTokensOut: bigint
  ) => {
    return writeContractAsync({
      address: curveAddress,
      abi: BondingCurveABI,
      functionName: "buy",
      args: [minTokensOut],
      value: valueInWei,
    });
  };

  return { buy, ...rest };
}

export function useSellToken() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const sell = async (
    curveAddress: `0x${string}`,
    tokensIn: bigint,
    minMonOut: bigint
  ) => {
    return writeContractAsync({
      address: curveAddress,
      abi: BondingCurveABI,
      functionName: "sell",
      args: [tokensIn, minMonOut],
    });
  };

  return { sell, ...rest };
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Minimal ERC-20 ABI (approve + balanceOf — used by TradePanel sell flow)          */
/* ──────────────────────────────────────────────────────────────────────────────── */

/* ──────────────────────────────────────────────────────────────────────────────── */
/* DEX ABIs (LickPair, LickFactory, GraduationRouter, LickRouter)                   */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const LickPairABI = [
  {
    type: "function",
    name: "getReserves",
    inputs: [],
    outputs: [
      { name: "_reserve0", type: "uint112", internalType: "uint112" },
      { name: "_reserve1", type: "uint112", internalType: "uint112" },
      { name: "_blockTimestampLast", type: "uint32", internalType: "uint32" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "token0",
    inputs: [],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "token1",
    inputs: [],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
] as const satisfies Abi;

export const LickFactoryABI = [
  {
    type: "function",
    name: "getPair",
    inputs: [
      { name: "tokenA", type: "address", internalType: "address" },
      { name: "tokenB", type: "address", internalType: "address" },
    ],
    outputs: [{ name: "pair", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
] as const satisfies Abi;

export const GraduationRouterABI = [
  {
    type: "function",
    name: "tokenToPair",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "address", internalType: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "migrateLiquidity",
    inputs: [{ name: "token", type: "address", internalType: "address" }],
    outputs: [{ name: "pair", type: "address", internalType: "address" }],
    stateMutability: "nonpayable",
  },
] as const satisfies Abi;

export const LickRouterABI = [
  {
    type: "function",
    name: "swapExactETHForTokens",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "amountOutMin", type: "uint256", internalType: "uint256" },
      { name: "to", type: "address", internalType: "address" },
      { name: "deadline", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "amountOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "swapExactTokensForETH",
    inputs: [
      { name: "token", type: "address", internalType: "address" },
      { name: "amountIn", type: "uint256", internalType: "uint256" },
      { name: "amountOutMin", type: "uint256", internalType: "uint256" },
      { name: "to", type: "address", internalType: "address" },
      { name: "deadline", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "amountOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "getAmountOut",
    inputs: [
      { name: "amountIn", type: "uint256", internalType: "uint256" },
      { name: "reserveIn", type: "uint256", internalType: "uint256" },
      { name: "reserveOut", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "amountOut", type: "uint256", internalType: "uint256" }],
    stateMutability: "pure",
  },
] as const satisfies Abi;

/**
 * V2 0.25% fee amount-out calculation (mirrors LickPair invariant).
 * amountInWithFee = amountIn × 9975
 * amountOut = (amountInWithFee × reserveOut) / (reserveIn × 10000 + amountInWithFee)
 */
export function getDexAmountOut(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint
): bigint {
  if (amountIn === 0n || reserveIn === 0n || reserveOut === 0n) return 0n;
  const amountInWithFee = amountIn * 9975n;
  const numerator = amountInWithFee * reserveOut;
  const denominator = reserveIn * 10000n + amountInWithFee;
  return numerator / denominator;
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* DEX Read Hooks                                                                   */
/* ──────────────────────────────────────────────────────────────────────────────── */

/**
 * Read GraduationRouter.tokenToPair:
 *  - address(0)  → not yet migrated
 *  - address(1)  → migration in-progress (sentinel)
 *  - other       → pair address (migrated)
 */
export function useTokenPair(tokenAddress: `0x${string}`) {
  const { data, isLoading, refetch } = useReadContract({
    address: GRADUATION_ROUTER_ADDRESS,
    abi: GraduationRouterABI,
    functionName: "tokenToPair",
    args: [tokenAddress],
    query: {
      enabled: GRADUATION_ROUTER_ADDRESS !== ZERO_ADDRESS && !!tokenAddress,
      // Poll every 8s so the UI updates shortly after migration completes.
      // Once migrated, `refetchInterval` returns `false` to stop polling —
      // a resolved pair address never changes, so there's nothing to catch.
      staleTime: 5_000,
      refetchInterval: (query) => {
        const raw = query.state.data as `0x${string}` | undefined;
        const migrated =
          !!raw &&
          raw !== "0x0000000000000000000000000000000000000000" &&
          raw !== "0x0000000000000000000000000000000000000001";
        return migrated ? false : 8_000;
      },
    },
  });
  const raw = data as `0x${string}` | undefined;
  const isMigrated =
    !!raw &&
    raw !== "0x0000000000000000000000000000000000000000" &&
    raw !== "0x0000000000000000000000000000000000000001";
  const pairAddress = isMigrated ? raw : undefined;
  return { pairAddress, isMigrated, isLoading, refetch };
}

/**
 * Read LickPair reserves and derive sorted (reserveWmon, reserveToken).
 * Returns null values when the pair address is not yet known.
 * Uses a single grouped useReadContracts call to batch getReserves + token0.
 */
export function usePairReserves(
  pairAddress: `0x${string}` | undefined,
  _tokenAddress: `0x${string}`
) {
  const { data } = useReadContracts({
    contracts: [
      {
        address: pairAddress,
        abi: LickPairABI,
        functionName: "getReserves",
      },
      {
        address: pairAddress,
        abi: LickPairABI,
        functionName: "token0",
      },
    ],
    query: {
      enabled: !!pairAddress,
      staleTime: 15_000,
      refetchInterval: 15_000,
    },
  });

  const reservesRaw = data?.[0]?.result as [bigint, bigint, number] | undefined;
  const token0Raw = data?.[1]?.result as `0x${string}` | undefined;

  if (!reservesRaw || !token0Raw) {
    return { reserveWmon: 0n, reserveToken: 0n, dexPriceMonPerToken: 0 };
  }

  const [r0, r1] = reservesRaw;
  const token0 = token0Raw;

  // Sort: which reserve corresponds to WMON and which to the LickToken
  const [reserveWmon, reserveToken] =
    token0.toLowerCase() === WMON_ADDRESS.toLowerCase()
      ? [r0, r1]
      : [r1, r0];

  // Spot price: MON per token (both in 1e18, ratio cancels)
  const dexPriceMonPerToken =
    reserveToken > 0n ? Number(reserveWmon) / Number(reserveToken) : 0;

  return { reserveWmon, reserveToken, dexPriceMonPerToken };
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* DEX Write Hooks                                                                  */
/* ──────────────────────────────────────────────────────────────────────────────── */

/** Trigger liquidity migration for a graduated token. */
export function useMigrateLiquidity() {
  const { writeContractAsync, isPending, isSuccess, error } = useWriteContract();

  const migrate = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: GRADUATION_ROUTER_ADDRESS,
      abi: GraduationRouterABI,
      functionName: "migrateLiquidity",
      args: [tokenAddress],
    });
  };

  return { migrate, isPending, isSuccess, error };
}

/** Swap exact MON for LickToken via LickRouter (post-graduation DEX). */
export function useDexBuy() {
  const { writeContractAsync, isPending, error } = useWriteContract();

  const dexBuy = async (
    tokenAddress: `0x${string}`,
    amountIn: bigint,       // native MON in wei
    amountOutMin: bigint,   // min tokens out (slippage)
    to: `0x${string}`,
    deadlineSec?: number    // seconds from now, default 300
  ) => {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + (deadlineSec ?? 300));
    return writeContractAsync({
      address: LICK_ROUTER_ADDRESS,
      abi: LickRouterABI,
      functionName: "swapExactETHForTokens",
      args: [tokenAddress, amountOutMin, to, deadline],
      value: amountIn,
    });
  };

  return { dexBuy, isPending, error };
}

/** Swap exact LickToken for native MON via LickRouter (post-graduation DEX). */
export function useDexSell() {
  const { writeContractAsync, isPending, error } = useWriteContract();

  const dexSell = async (
    tokenAddress: `0x${string}`,
    amountIn: bigint,       // tokens in wei
    amountOutMin: bigint,   // min MON out (slippage)
    to: `0x${string}`,
    deadlineSec?: number
  ) => {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + (deadlineSec ?? 300));
    return writeContractAsync({
      address: LICK_ROUTER_ADDRESS,
      abi: LickRouterABI,
      functionName: "swapExactTokensForETH",
      args: [tokenAddress, amountIn, amountOutMin, to, deadline],
    });
  };

  return { dexSell, isPending, error };
}

export const ERC20ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address", internalType: "address" },
      { name: "amount", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
] as const satisfies Abi;

export function useBetYes() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const betYes = async (tokenAddress: `0x${string}`, valueInWei: bigint) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "betYes",
      args: [tokenAddress],
      value: valueInWei,
    });
  };

  return { betYes, ...rest };
}

export function useBetNo() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const betNo = async (tokenAddress: `0x${string}`, valueInWei: bigint) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "betNo",
      args: [tokenAddress],
      value: valueInWei,
    });
  };

  return { betNo, ...rest };
}

export function useClaimWinnings() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const claim = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "claimWinnings",
      args: [tokenAddress],
    });
  };

  return { claim, ...rest };
}

export function useWithdrawRefund() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const withdraw = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "withdrawRefund",
      args: [tokenAddress],
    });
  };

  return { withdraw, ...rest };
}

export function useRefundOneSidedMarket() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const refund = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "refundOneSidedMarket",
      args: [tokenAddress],
    });
  };

  return { refund, ...rest };
}

export function useResolveMarket() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const resolve = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "resolveMarket",
      args: [tokenAddress],
    });
  };

  return { resolve, ...rest };
}

export function useSweepProtocolFee() {
  const { writeContractAsync, ...rest } = useWriteContract();

  const sweep = async (tokenAddress: `0x${string}`) => {
    return writeContractAsync({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PredictionMarketABI,
      functionName: "sweepProtocolFee",
      args: [tokenAddress],
    });
  };

  return { sweep, ...rest };
}

export function useFeeSwept(tokenAddress: `0x${string}` | undefined) {
  return useReadContract({
    address: PREDICTION_MARKET_ADDRESS,
    abi: PredictionMarketABI,
    functionName: "feeSwept",
    args: tokenAddress ? [tokenAddress] : undefined,
    query: { enabled: PREDICTION_MARKET_DEPLOYED && !!tokenAddress },
  });
}